import React from 'react';
import { isHeroOwnedByParticipant } from '../../data/heroCatalog.js';

const ATTR_CONFIG = [
  { key: 'durabilidad', label: 'Durabilidad', icon: '🛡️', grad: 'linear-gradient(90deg, #16a34a, #4ade80)' },
  { key: 'ofensiva', label: 'Ofensiva', icon: '⚔️', grad: 'linear-gradient(90deg, #ea580c, #facc15)' },
  { key: 'efectoHabilidad', label: 'Efecto de Habilidad', icon: '✨', grad: 'linear-gradient(90deg, #0ea5e9, #a855f7)' },
  { key: 'dificultad', label: 'Dificultad', icon: '🎯', grad: 'linear-gradient(90deg, #db2777, #fb7185)' },
];

const RING_RADIUS = 25;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * 5. Interfaz HUD estilo Mobile Legends superpuesta al Canvas R3F:
 * - Izquierda: Selector de héroes con retratos y brillo de rol
 * - Arriba-centro/derecha: Nombre, Rol, Especialidad y 4 barras animadas de atributos
 * - Abajo a la derecha: 4 botones circulares de habilidades con cooldown SVG visual
 */
export function HeroHudOverlay({
  heroes,
  selectedHero,
  activeAbility,
  cooldowns,
  participant,
  onSelectHero,
  onCastAbility,
  onPlayArena,
}) {
  const owned = isHeroOwnedByParticipant(selectedHero, participant);

  return (
    <div className="r3f-hud-root" style={{ '--r3f-accent': selectedHero.accentHex }}>
      {/* LEFT PANEL: Mobile Legends Hero Selector */}
      <aside className="r3f-hero-rail" aria-label="Selector de Héroes 3D">
        <div className="r3f-rail-title">HÉROES</div>
        <div className="r3f-rail-list" role="listbox">
          {heroes.map((h) => {
            const isSel = h.id === selectedHero.id;
            const isOwned = isHeroOwnedByParticipant(h, participant);
            return (
              <button
                key={h.id}
                type="button"
                role="option"
                aria-selected={isSel}
                className={`r3f-rail-item${isSel ? ' is-selected' : ''}`}
                style={{ '--item-accent': h.accentHex }}
                onClick={() => onSelectHero(h.id)}
              >
                <img src={h.portraitUrl} alt={h.name} loading="lazy" />
                <div className="r3f-rail-meta">
                  <strong>{h.name}</strong>
                  <span>{h.role}</span>
                </div>
                {isOwned && (
                  <span className="r3f-rail-crown" title="+15% Poder en Arena">
                    👑
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </aside>

      {/* TOP RIGHT: Hero Identity, Role & 4 Animated Mobile Legends Attribute Bars */}
      <section className="r3f-stats-panel" aria-label="Atributos del Héroe">
        <div className="r3f-identity-badges">
          <span className="r3f-role-tag">{selectedHero.role}</span>
          <span className="r3f-spec-tag">{selectedHero.specialty}</span>
          <span className={`r3f-own-tag${owned ? ' is-owned' : ''}`}>
            {owned ? '👑 EN TU REINO (+15%)' : '🆓 ROTACIÓN GRATIS'}
          </span>
        </div>

        <h3 className="r3f-hero-title">{selectedHero.name}</h3>
        <p className="r3f-hero-subtitle">{selectedHero.title}</p>

        <div className="r3f-attr-list">
          {ATTR_CONFIG.map((attr) => {
            const val = selectedHero.attributes[attr.key] ?? 50;
            return (
              <div key={attr.key} className="r3f-attr-row">
                <span className="r3f-attr-label">
                  {attr.icon} {attr.label}
                </span>
                <div className="r3f-attr-track">
                  <div
                    className="r3f-attr-fill"
                    style={{ width: `${val}%`, background: attr.grad }}
                  />
                </div>
                <strong className="r3f-attr-val">{val}</strong>
              </div>
            );
          })}
        </div>

        {onPlayArena && (
          <button
            type="button"
            className="r3f-arena-cta"
            onClick={() => onPlayArena(selectedHero.id)}
          >
            ⚔️ Jugar en Arena MOBA con {selectedHero.name}
          </button>
        )}
      </section>

      {/* BOTTOM CENTER: Orbit tip badge */}
      <div className="r3f-orbit-hint" aria-hidden="true">
        🔄 Arrastra para rotar 360° · Pellizca/Scroll para zoom
      </div>

      {/* BOTTOM RIGHT: Active Skill Tooltip + 4 Circular Ability Buttons with SVG Cooldown */}
      <section className="r3f-skills-dock" aria-label="Habilidades del Héroe">
        {activeAbility && (
          <div className="r3f-skill-toast">
            <div className="r3f-skill-toast__head">
              <strong>
                {activeAbility.icon} {activeAbility.name}
              </strong>
              <span>⏱️ {activeAbility.cooldown}s</span>
            </div>
            <p>{activeAbility.desc}</p>
          </div>
        )}

        <div className="r3f-skill-row">
          {selectedHero.abilities.map((ab) => {
            const rem = cooldowns[ab.slot] || 0;
            const onCd = rem > 0.05;
            const ratio = onCd ? Math.min(1, rem / ab.cooldown) : 0;
            const dashOffset = RING_CIRCUMFERENCE * (1 - ratio);
            const isSelected = activeAbility?.slot === ab.slot;

            return (
              <button
                key={ab.slot}
                type="button"
                disabled={onCd}
                className={`r3f-ability-btn${ab.isUltimate ? ' is-ultimate' : ''}${
                  onCd ? ' is-cooldown' : ''
                }${isSelected ? ' is-active' : ''}`}
                style={{ '--ab-color': ab.color }}
                title={`${ab.name} (${ab.clipName})`}
                onClick={() => onCastAbility(ab)}
              >
                <svg className="r3f-cd-svg" viewBox="0 0 60 60" aria-hidden="true">
                  <circle className="r3f-cd-track" cx="30" cy="30" r={RING_RADIUS} />
                  {onCd && (
                    <circle
                      className="r3f-cd-ring"
                      cx="30"
                      cy="30"
                      r={RING_RADIUS}
                      strokeDasharray={RING_CIRCUMFERENCE}
                      strokeDashoffset={dashOffset}
                    />
                  )}
                </svg>

                <span className="r3f-ability-ico">{ab.icon}</span>
                <span className="r3f-ability-tag">{ab.keyHint}</span>

                {onCd && (
                  <span className="r3f-ability-cd-num">{rem.toFixed(1)}</span>
                )}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
