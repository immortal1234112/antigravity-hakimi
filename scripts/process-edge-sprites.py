import os
from collections import deque
import numpy as np
from PIL import Image

OUT_W = 288
OUT_H = 512
SRC_Y0 = 35
SRC_Y1 = 608
DRAW_H = 446
OFFSET_Y = 46  # bottom at 46 + 446 = 492, matching BOTTOM_Y = 492 in process-sprites.mjs

RAW_DIR = os.path.abspath("assets_raw")
OUT_DIR = os.path.abspath("public/sprites")


def find_dark_bar(arr: np.ndarray):
    col_mean = arr.mean(axis=(0, 2))
    dark_cols = np.where(col_mean < 120)[0]
    if len(dark_cols) == 0:
        raise RuntimeError("Could not detect vertical black divider bar")
    d0, d1 = int(dark_cols[0]), int(dark_cols[-1])
    mid = (d0 + d1) // 2
    lum = arr[:, mid, :].mean(axis=1)
    paw_ys = np.where(lum > 100)[0]
    if len(paw_ys) == 0:
        raise RuntimeError("Could not detect paw interruption on divider bar")
    py0, py1 = int(paw_ys.min()), int(paw_ys.max())
    return d0, d1, py0, py1


def connected_components(mask: np.ndarray):
    h, w = mask.shape
    labels = np.zeros((h, w), dtype=np.int32)
    comps = []
    cur_label = 0
    for y in range(h):
        for x in range(w):
            if mask[y, x] and labels[y, x] == 0:
                cur_label += 1
                q = deque([(y, x)])
                labels[y, x] = cur_label
                cnt = 0
                x0 = x1 = x
                y0 = y1 = y
                while q:
                    cy, cx = q.popleft()
                    cnt += 1
                    if cx < x0:
                        x0 = cx
                    if cx > x1:
                        x1 = cx
                    if cy < y0:
                        y0 = cy
                    if cy > y1:
                        y1 = cy
                    if cy > 0 and mask[cy - 1, cx] and labels[cy - 1, cx] == 0:
                        labels[cy - 1, cx] = cur_label
                        q.append((cy - 1, cx))
                    if cy + 1 < h and mask[cy + 1, cx] and labels[cy + 1, cx] == 0:
                        labels[cy + 1, cx] = cur_label
                        q.append((cy + 1, cx))
                    if cx > 0 and mask[cy, cx - 1] and labels[cy, cx - 1] == 0:
                        labels[cy, cx - 1] = cur_label
                        q.append((cy, cx - 1))
                    if cx + 1 < w and mask[cy, cx + 1] and labels[cy, cx + 1] == 0:
                        labels[cy, cx + 1] = cur_label
                        q.append((cy, cx + 1))
                comps.append((cur_label, cnt, (x0, y0, x1, y1)))
    return labels, comps


def flood_fill_bg(passable: np.ndarray) -> np.ndarray:
    h, w = passable.shape
    bg = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if passable[y, x] and not bg[y, x]:
                bg[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if passable[y, x] and not bg[y, x]:
                bg[y, x] = True
                q.append((y, x))
    while q:
        cy, cx = q.popleft()
        if cy > 0 and passable[cy - 1, cx] and not bg[cy - 1, cx]:
            bg[cy - 1, cx] = True
            q.append((cy - 1, cx))
        if cy + 1 < h and passable[cy + 1, cx] and not bg[cy + 1, cx]:
            bg[cy + 1, cx] = True
            q.append((cy + 1, cx))
        if cx > 0 and passable[cy, cx - 1] and not bg[cy, cx - 1]:
            bg[cy, cx - 1] = True
            q.append((cy, cx - 1))
        if cx + 1 < w and passable[cy, cx + 1] and not bg[cy, cx + 1]:
            bg[cy, cx + 1] = True
            q.append((cy, cx + 1))
    return bg


def compute_bfs_distance(bg_mask: np.ndarray, max_dist: int = 3) -> np.ndarray:
    h, w = bg_mask.shape
    dist = np.full((h, w), 255, dtype=np.uint8)
    q = deque()
    ys, xs = np.where(bg_mask)
    for y, x in zip(ys, xs):
        dist[y, x] = 0
        q.append((int(y), int(x)))
    while q:
        cy, cx = q.popleft()
        d = int(dist[cy, cx])
        if d >= max_dist:
            continue
        nd = d + 1
        if cy > 0 and dist[cy - 1, cx] > nd:
            dist[cy - 1, cx] = nd
            q.append((cy - 1, cx))
        if cy + 1 < h and dist[cy + 1, cx] > nd:
            dist[cy + 1, cx] = nd
            q.append((cy + 1, cx))
        if cx > 0 and dist[cy, cx - 1] > nd:
            dist[cy, cx - 1] = nd
            q.append((cy, cx - 1))
        if cx + 1 < w and dist[cy, cx + 1] > nd:
            dist[cy, cx + 1] = nd
            q.append((cy, cx + 1))
    return dist


def extract_clean_rgba(arr: np.ndarray, side: str) -> tuple[np.ndarray, int, int, int, int]:
    h, w, _ = arr.shape
    d0, d1, py0, py1 = find_dark_bar(arr)

    bar_mask = np.zeros((h, w), dtype=bool)
    bar_mask[: max(0, py0 - 4), max(0, d0 - 2) : min(w, d1 + 3)] = True
    bar_mask[min(h, py1 + 4) :, max(0, d0 - 2) : min(w, d1 + 3)] = True

    nonwhite = arr.min(axis=2) < 242
    fg_raw = nonwhite & (~bar_mask)

    labels, comps = connected_components(fg_raw)
    if not comps:
        raise RuntimeError(f"No foreground components found for {side}")
    comps_sorted = sorted(comps, key=lambda c: c[1], reverse=True)
    main_label = comps_sorted[0][0]

    keep_labels = {main_label}
    for lbl, cnt, (x0, y0, x1, y1) in comps_sorted[1:]:
        # Keep ahoge near the top of the bar (within 45px horizontally of d0..d1, y < 100)
        horiz_near = not (x1 < d0 - 45 or x0 > d1 + 45)
        if horiz_near and y0 < 100 and cnt >= 25:
            keep_labels.add(lbl)

    kept_fg = np.isin(labels, list(keep_labels))

    # Flood fill white background from borders (treating bar_mask as passable/bg)
    is_white_or_bar = (arr.min(axis=2) >= 244) | bar_mask | (~kept_fg & (arr.min(axis=2) >= 230))
    # Ensure kept foreground blocks flood fill, while discarded sparkles become passable
    passable = (~kept_fg) & (is_white_or_bar | (~fg_raw) | True)
    # Wait: passable should only be pixels that are NOT kept_fg AND (white-ish or bar_mask or discarded sparkle)
    # Actually any pixel outside kept_fg that wasn't kept is background!
    # Wait - interior white pockets INSIDE kept_fg ARE in (~kept_fg) because nonwhite was <242, so interior white has fg_raw=False!
    # Therefore we MUST gate passable on being connected from image borders through (~kept_fg), which naturally stops at kept_fg outlines!
    passable = ~kept_fg
    bg_mask = flood_fill_bg(passable)

    # Punch out ONLY the 2 tiny enclosed white hair-curl holes inside the outer wavy hair
    # right: x in [150, 240], y in [300, 460]; left: x in [535, 620], y in [300, 460]
    inner_white = (arr.min(axis=2) >= 250) & (~bg_mask) & (~bar_mask) & (~kept_fg)
    if side == "right":
        roi_mask = np.zeros((h, w), dtype=bool)
        roi_mask[300:461, 150:241] = True
    else:
        roi_mask = np.zeros((h, w), dtype=bool)
        roi_mask[300:461, 535:621] = True

    hole_candidates = inner_white & roi_mask
    h_labels, h_comps = connected_components(hole_candidates)
    for lbl, cnt, _ in sorted(h_comps, key=lambda c: c[1], reverse=True)[:2]:
        if cnt >= 40:
            bg_mask[h_labels == lbl] = True

    # Also treat bar_mask itself as background so edge distance doesn't bleed into bar
    bg_mask = bg_mask | bar_mask

    # Compute BFS distance from bg_mask (1..3)
    dist = compute_bfs_distance(bg_mask, max_dist=3)

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = arr
    rgba[~bg_mask, 3] = 255

    # Anti-aliased edge un-matting against #FFFFFF at dist 1..2
    solid_mask = (~bg_mask) & (dist >= 3)
    fallback_fg = np.array([70.0, 56.0, 94.0], dtype=np.float32)

    fringe_ys, fringe_xs = np.where((~bg_mask) & (dist <= 2))
    for y, x in zip(fringe_ys, fringe_xs):
        d = int(dist[y, x])
        y0 = max(0, y - 2)
        y1 = min(h, y + 3)
        x0 = max(0, x - 2)
        x1 = min(w, x + 3)
        win_solid = solid_mask[y0:y1, x0:x1]
        if win_solid.any():
            c_fg = arr[y0:y1, x0:x1][win_solid].mean(axis=0).astype(np.float32)
        else:
            c_fg = fallback_fg

        c_obs = arr[y, x].astype(np.float32)
        # Project (255 - c_obs) onto (255 - c_fg) to estimate foreground coverage alpha
        vec = 255.0 - c_fg
        denom = float(np.dot(vec, vec))
        if denom > 30.0:
            alpha = float(np.dot(255.0 - c_obs, vec) / denom)
        else:
            # Very light foreground pixel near white bg; use luminance drop
            alpha = float((255.0 - c_obs.min()) / max(12.0, 255.0 - c_fg.min()))

        alpha = max(0.0, min(1.0, alpha))
        if d == 1:
            # Slightly tighten outer 1px fringe to avoid any residual bright halo
            alpha = max(0.0, min(1.0, (alpha - 0.06) / 0.94))
        else:
            # dist == 2: keep largely solid unless clearly white-contaminated
            alpha = max(alpha, 0.55) if alpha > 0.25 else alpha

        if alpha < 0.04:
            rgba[y, x] = [0, 0, 0, 0]
            continue

        # Decontaminate white background bleed: C_obs = alpha * C_rec + (1 - alpha) * 255
        c_rec = (c_obs - (1.0 - alpha) * 255.0) / max(alpha, 0.12)
        c_rec = np.clip(c_rec, 0.0, 255.0)
        if alpha < 0.35:
            blend = alpha / 0.35
            c_rec = blend * c_rec + (1.0 - blend) * c_fg
        rgba[y, x, :3] = np.clip(np.round(c_rec), 0, 255).astype(np.uint8)
        rgba[y, x, 3] = int(round(alpha * 255))

    return rgba, d0, d1, py0, py1


def alpha_composite_over(dst: np.ndarray, src: np.ndarray, x0: int, y0: int):
    sh, sw, _ = src.shape
    sa = src[:, :, 3:4].astype(np.float32) / 255.0
    da = dst[y0 : y0 + sh, x0 : x0 + sw, 3:4].astype(np.float32) / 255.0
    out_a = sa + da * (1.0 - sa)
    safe_a = np.maximum(out_a, 1e-5)
    src_rgb = src[:, :, :3].astype(np.float32)
    dst_rgb = dst[y0 : y0 + sh, x0 : x0 + sw, :3].astype(np.float32)
    out_rgb = (src_rgb * sa + dst_rgb * da * (1.0 - sa)) / safe_a
    out_rgb = np.where(out_a > 1e-4, out_rgb, 0.0)
    dst[y0 : y0 + sh, x0 : x0 + sw, :3] = np.clip(np.round(out_rgb), 0, 255).astype(np.uint8)
    dst[y0 : y0 + sh, x0 : x0 + sw, 3] = np.clip(np.round(out_a[:, :, 0] * 255.0), 0, 255).astype(np.uint8)


def premultiplied_lanczos_resize(rgba: np.ndarray, target_w: int, target_h: int) -> Image.Image:
    # Premultiply RGB by alpha so Lanczos resampling produces zero dark/white fringes
    a = rgba[:, :, 3:4].astype(np.float32) / 255.0
    prem = np.zeros_like(rgba, dtype=np.float32)
    prem[:, :, :3] = rgba[:, :, :3].astype(np.float32) * a
    prem[:, :, 3] = rgba[:, :, 3].astype(np.float32)
    pil_prem = Image.fromarray(np.clip(np.round(prem), 0, 255).astype(np.uint8), mode="RGBA")
    resized = pil_prem.resize((target_w, target_h), Image.Resampling.LANCZOS)
    rarr = np.array(resized).astype(np.float32)
    ra = rarr[:, :, 3:4] / 255.0
    out = np.zeros_like(rarr, dtype=np.uint8)
    mask = ra[:, :, 0] > 0.004
    rgb = np.zeros_like(rarr[:, :, :3])
    rgb[mask] = rarr[:, :, :3][mask] / ra[mask]
    out[:, :, :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(np.round(rarr[:, :, 3]), 0, 255).astype(np.uint8)
    return Image.fromarray(out, mode="RGBA")


def build_edge_sprite(ref_path: str, side: str) -> Image.Image:
    arr = np.array(Image.open(ref_path).convert("RGB"))
    rgba, d0, d1, py0, py1 = extract_clean_rgba(arr, side)
    h, w, _ = rgba.shape

    paw_y0 = max(0, py0 - 12)
    paw_y1 = min(h, py1 + 10)

    if side == "right":
        cut_x = d0 - 2  # inclusive right edge of cropped body
        # Extract paw spanning x in [d0 - 14 .. d1 + 26]
        px0 = max(0, d0 - 14)
        px1 = min(w, d1 + 27)
        paw = rgba[paw_y0:paw_y1, px0:px1].copy()
        # Clean any stray dark bar cap pixels above/below the paw at x in [d0-14..d1+2]
        # Inside paw band, keep only the connected component that overlaps x >= d1 (the protruding paw)
        paw_fg = paw[:, :, 3] > 16
        p_lbls, p_comps = connected_components(paw_fg)
        bar_rel_x = (d1 + 1) - px0
        keep_p = [lbl for lbl, _, (_, _, cx1, _) in p_comps if cx1 >= bar_rel_x]
        if keep_p:
            paw[~np.isin(p_lbls, keep_p)] = 0

        # Trim trailing empty columns on both sides of paw
        nz_cols = np.where(paw[:, :, 3] > 8)[1]
        paw = paw[:, int(nz_cols.min()) : int(nz_cols.max()) + 1]
        # Flip horizontally so fingers point inward (left) and wrist is flush at right
        paw_flipped = paw[:, ::-1].copy()
        pw = paw_flipped.shape[1]

        # Crop body to [0 .. cut_x]
        body = rgba[:, : cut_x + 1].copy()
        # Composite flipped paw flush at right edge of body
        alpha_composite_over(body, paw_flipped, body.shape[1] - pw, paw_y0)

        # Crop vertical range [SRC_Y0 .. SRC_Y1] and keep horizontally from char min_x to cut_x
        sub = body[SRC_Y0 : SRC_Y1 + 1, :, :]
        nz_x = np.where(sub[:, :, 3] > 8)[1]
        min_x = max(0, int(nz_x.min()) - 2)
        cropped = sub[:, min_x:, :]
    else:
        cut_x = d1 + 2  # inclusive left edge of cropped body
        px0 = max(0, d0 - 24)
        px1 = min(w, d1 + 14)
        paw = rgba[paw_y0:paw_y1, px0:px1].copy()
        paw_fg = paw[:, :, 3] > 16
        p_lbls, p_comps = connected_components(paw_fg)
        bar_rel_x = (d0 - 1) - px0
        keep_p = [lbl for lbl, _, (cx0, _, _, _) in p_comps if cx0 <= bar_rel_x]
        if keep_p:
            paw[~np.isin(p_lbls, keep_p)] = 0

        nz_cols = np.where(paw[:, :, 3] > 8)[1]
        paw = paw[:, int(nz_cols.min()) : int(nz_cols.max()) + 1]
        # Flip horizontally so fingers point inward (right) and wrist is flush at left
        paw_flipped = paw[:, ::-1].copy()

        # Crop body to [cut_x .. w)
        body = rgba[:, cut_x:].copy()
        # Composite flipped paw flush at left edge of body
        alpha_composite_over(body, paw_flipped, 0, paw_y0)

        sub = body[SRC_Y0 : SRC_Y1 + 1, :, :]
        nz_x = np.where(sub[:, :, 3] > 8)[1]
        max_x = min(sub.shape[1] - 1, int(nz_x.max()) + 2)
        cropped = sub[:, : max_x + 1, :]

    src_h = cropped.shape[0]
    src_w = cropped.shape[1]
    scale = DRAW_H / src_h
    draw_w = min(OUT_W, int(round(src_w * scale)))
    resized = premultiplied_lanczos_resize(cropped, draw_w, DRAW_H)

    canvas = Image.new("RGBA", (OUT_W, OUT_H), (0, 0, 0, 0))
    offset_x = (OUT_W - draw_w) if side == "right" else 0
    canvas.paste(resized, (offset_x, OFFSET_Y), resized)
    return canvas


def create_verify_sheet(sprites: list[tuple[str, Image.Image, str]]) -> Image.Image:
    # Each cell: 288x512 scaled 0.5x -> 144x256
    cw, ch = OUT_W // 2, OUT_H // 2
    sheet = Image.new("RGBA", (cw * len(sprites), ch * 2), (0, 0, 0, 255))
    dark_bg = (21, 20, 38, 255)
    light_bg = (243, 244, 248, 255)

    for idx, (_name, im, edge) in enumerate(sprites):
        thumb = im.resize((cw, ch), Image.Resampling.LANCZOS)
        for row, bg_col in enumerate((dark_bg, light_bg)):
            cell = Image.new("RGBA", (cw, ch), bg_col)
            cell.alpha_composite(thumb)
            # Draw 1px cyan/magenta border along the docked edge
            arr = np.array(cell)
            border_col = [236, 72, 153, 255] if row == 0 else [6, 182, 212, 255]
            if edge == "left":
                arr[:, 0] = border_col
            else:
                arr[:, -1] = border_col
            cell = Image.fromarray(arr, mode="RGBA")
            sheet.paste(cell, (idx * cw, row * ch))
    return sheet


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    right_ref = os.path.join(RAW_DIR, "peek-right-ref.webp")
    left_ref = os.path.join(RAW_DIR, "peek-left-ref.webp")

    peek_right_rest = build_edge_sprite(right_ref, "right")
    peek_left_rest = peek_right_rest.transpose(Image.Transpose.FLIP_LEFT_RIGHT)

    peek_left_wave = build_edge_sprite(left_ref, "left")
    peek_right_wave = peek_left_wave.transpose(Image.Transpose.FLIP_LEFT_RIGHT)

    outputs = [
        ("peek-left-rest.png", peek_left_rest, "left"),
        ("peek-left-wave.png", peek_left_wave, "left"),
        ("peek-right-rest.png", peek_right_rest, "right"),
        ("peek-right-wave.png", peek_right_wave, "right"),
    ]

    for fname, im, _edge in outputs:
        out_path = os.path.join(OUT_DIR, fname)
        im.save(out_path, "PNG")
        print(f"Saved {out_path} ({im.size[0]}x{im.size[1]})")

    sheet = create_verify_sheet(outputs)
    verify_path = os.path.join(RAW_DIR, "_verify_edge_sheet.png")
    sheet.save(verify_path, "PNG")
    print(f"Saved verification sheet: {verify_path}")


if __name__ == "__main__":
    main()
