import React, { useEffect, useState } from 'react';
import { Flame, Maximize2, Minimize2, Minus, X } from 'lucide-react';

export const DesktopGameWindow: React.FC = () => {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    document.documentElement.classList.add('is-transparent-window');
    document.body.classList.add('is-transparent-window');
    return () => {
      document.documentElement.classList.remove('is-transparent-window');
      document.body.classList.remove('is-transparent-window');
    };
  }, []);

  useEffect(() => {
    return window.desktopPet?.onSync((event, payload) => {
      if (event === 'game-maximize-state' && typeof payload === 'boolean') {
        setIsMaximized(payload);
      }
    });
  }, []);

  const handleToggleMaximize = () => {
    void window.desktopPet?.toggleMaximizeCurrentWindow().then((nextState) => {
      if (typeof nextState === 'boolean') {
        setIsMaximized(nextState);
      }
    });
  };

  return (
    <div className={`desktop-panel-shell desktop-game-shell ${isMaximized ? 'is-maximized' : ''}`}>
      <div className="desktop-panel-titlebar desktop-game-titlebar">
        <div className="desktop-panel-brand">
          <Flame size={15} color="#c084fc" />
          <span>星辰哈基米 · 赛博炼蛊</span>
        </div>

        <div className="desktop-panel-tabs">
          <button
            type="button"
            className="panel-close-btn"
            onClick={() => window.desktopPet?.minimizeCurrentWindow()}
            title="最小化"
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            className="panel-close-btn"
            onClick={handleToggleMaximize}
            title={isMaximized ? '还原' : '最大化'}
          >
            {isMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
          <button
            type="button"
            className="panel-close-btn is-danger"
            onClick={() => window.desktopPet?.closeCurrentWindow()}
            title="关闭窗口"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      <div className="desktop-game-body">
        <iframe
          className="desktop-game-frame"
          src="./minigame/index.html"
          title="赛博炼蛊模拟器"
          allow="autoplay"
        />
      </div>
    </div>
  );
};
