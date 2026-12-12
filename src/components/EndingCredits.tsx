import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEV_ENVIRONMENT,
  DEV_HIGHLIGHTS,
  DEV_STATS,
  ENDING_META,
  PRESENTATION_ROLES,
  TEAM_MEMBERS,
  type TeamMemberCredit,
} from '../endingCredits';
import '../ending-credits.css';

const CREDITS_DURATION_SECONDS = 42;

type Props = {
  onClose: () => void;
};

export function EndingCredits({ onClose }: Props) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const finaleRef = useRef<HTMLElement>(null);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const progressRef = useRef(0);
  const membersById = useMemo(
    () => new Map<TeamMemberCredit['id'], TeamMemberCredit>(TEAM_MEMBERS.map((member) => [member.id, member])),
    [],
  );

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    let rafId = 0;
    let lastTime: number | null = null;

    const applyPosition = () => {
      const viewport = viewportRef.current;
      const track = trackRef.current;
      const finale = finaleRef.current;
      if (!viewport || !track || !finale) return;

      const viewportHeight = viewport.clientHeight;
      const startY = viewportHeight * 0.92;
      const finaleCenter = finale.offsetTop + finale.offsetHeight / 2;
      const endY = Math.min(startY, viewportHeight / 2 - finaleCenter);
      const y = startY + (endY - startY) * progressRef.current;
      track.style.transform = `translate3d(0, ${y}px, 0)`;
    };

    const tick = (now: number) => {
      if (lastTime !== null && !pausedRef.current && progressRef.current < 1) {
        const dt = Math.min(0.1, (now - lastTime) / 1000);
        progressRef.current = Math.min(1, progressRef.current + dt / CREDITS_DURATION_SECONDS);
      }
      lastTime = now;
      applyPosition();
      rafId = requestAnimationFrame(tick);
    };

    applyPosition();
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleRestart = () => {
    progressRef.current = 0;
    setPaused(false);
  };

  return (
    <div className="ending-overlay" role="dialog" aria-modal="true" aria-label="エンディングクレジット">
      <div className="ending-controls">
        <button type="button" onClick={() => setPaused((p) => !p)}>
          {paused ? '再開' : '一時停止'}
        </button>
        <button type="button" onClick={handleRestart}>
          最初から
        </button>
        <button type="button" className="ending-close" onClick={onClose}>
          閉じる
        </button>
      </div>

      <div ref={viewportRef} className="ending-viewport">
        <div ref={trackRef} className="ending-track">
          <section className="ending-hero">
            <p className="ending-event-line">{ENDING_META.eventName} · {ENDING_META.theme}</p>
            <h1 className="ending-app-title">{ENDING_META.appName}</h1>
            <p className="ending-team-name">Team {ENDING_META.teamName}</p>
            <p className="ending-tagline">{ENDING_META.tagline}</p>
          </section>

          <section className="ending-section">
            <h2 className="ending-heading">TEAM &amp; ROLES</h2>
            <p className="ending-subheading">チームの役割分担</p>
            <ul className="ending-credit-list">
              {TEAM_MEMBERS.map((member) => (
                <li key={member.id} className="ending-credit-row">
                  <div className="ending-credit-role-col">{member.devRole}</div>
                  <div className="ending-credit-person-col">
                    <div className="ending-credit-person-head">
                      <img className="ending-avatar" src={member.icon} alt={member.name} />
                      <span className="ending-member-name">{member.name}</span>
                    </div>
                    <p className="ending-member-detail">{member.devDetail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="ending-section">
            <h2 className="ending-heading">PRESENTATION DAY</h2>
            <p className="ending-subheading">発表当日の役割分担</p>
            <ul className="ending-credit-list">
              {PRESENTATION_ROLES.map((group) => (
                <li key={group.role} className="ending-credit-row ending-credit-row-center">
                  <div className="ending-credit-role-col">{group.role}</div>
                  <div className="ending-credit-person-col">
                    <div className="ending-credit-person-head">
                      <span className="ending-avatar-group">
                        {group.memberIds.map((id) => {
                          const member = membersById.get(id);
                          if (!member) return null;
                          return (
                            <img
                              key={id}
                              className="ending-avatar-sm"
                              src={member.icon}
                              alt={member.name}
                            />
                          );
                        })}
                      </span>
                      <span className="ending-member-name">{group.names}</span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="ending-section">
            <h2 className="ending-heading">DEVELOPMENT ENVIRONMENT</h2>
            <p className="ending-subheading">開発環境</p>
            <div className="ending-env-list">
              {DEV_ENVIRONMENT.map((section) => (
                <div key={section.category} className="ending-env-group">
                  <h3>{section.category}</h3>
                  <ul className="ending-plain-lines">
                    {section.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>

          <section className="ending-section">
            <h2 className="ending-heading">DEVELOPMENT RECORDS</h2>
            <p className="ending-subheading">GitHub・これまでの開発</p>
            <ul className="ending-credit-list ending-stats-list">
              {DEV_STATS.map((stat) => (
                <li key={stat.label} className="ending-credit-row ending-credit-row-center">
                  <div className="ending-credit-role-col">{stat.label}</div>
                  <div className="ending-credit-person-col">
                    <span className="ending-stat-value">{stat.value}</span>
                  </div>
                </li>
              ))}
            </ul>
            <ul className="ending-plain-lines ending-highlights">
              {DEV_HIGHLIGHTS.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </section>

          <section ref={finaleRef} className="ending-finale">
            <p className="ending-finale-thanks">Thank you for watching!</p>
            <p className="ending-finale-sub">
              {ENDING_META.appName} — Team {ENDING_META.teamName} / {ENDING_META.eventFullName}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
