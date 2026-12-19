import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SHOWCASE_HEROES, SHOWCASE_HERO_MAP } from './data/showcaseHeroes.js';
import { ShowcaseCanvas } from './scene/ShowcaseCanvas.jsx';
import { HeroHudOverlay } from './ui/HeroHudOverlay.jsx';
import { ShowcaseLoader } from './ui/ShowcaseLoader.jsx';
import './ui/heroShowcase.css';

export function HeroShowcaseApp({
  initialHeroId = SHOWCASE_HEROES[0].id,
  participant = null,
  sound = null,
  onSelectHeroChange = null,
  onPlayArena = null,
}) {
  const [heroId, setHeroId] = useState(
    SHOWCASE_HERO_MAP[initialHeroId] ? initialHeroId : SHOWCASE_HEROES[0].id
  );
  const selectedHero = SHOWCASE_HERO_MAP[heroId] || SHOWCASE_HEROES[0];

  const [activeAbility, setActiveAbility] = useState(selectedHero.abilities[3]);
  const [actionRequest, setActionRequest] = useState(null);
  const [impactEvent, setImpactEvent] = useState(null);
  const [actionDoneToken, setActionDoneToken] = useState(0);
  const [cooldowns, setCooldowns] = useState({});
  const cooldownEndRef = useRef({});
  const seqRef = useRef(0);

  // Sync external initialHeroId updates
  useEffect(() => {
    if (initialHeroId && SHOWCASE_HERO_MAP[initialHeroId] && initialHeroId !== heroId) {
      setHeroId(initialHeroId);
    }
  }, [initialHeroId]);

  // Reset cooldowns & active tooltip when switching heroes
  useEffect(() => {
    cooldownEndRef.current = {};
    setCooldowns({});
    setActiveAbility(selectedHero.abilities[3]);
    setActionRequest(null);
    setImpactEvent(null);
  }, [selectedHero.id]);

  // Smooth 20Hz cooldown tick for circular SVG progress rings
  useEffect(() => {
    const id = setInterval(() => {
      const now = performance.now();
      const map = cooldownEndRef.current;
      let changed = false;
      const next = {};
      for (const [slot, endAt] of Object.entries(map)) {
        const rem = Math.max(0, (endAt - now) / 1000);
        if (rem > 0.02) {
          next[slot] = rem;
          changed = true;
        } else {
          delete map[slot];
          changed = true;
        }
      }
      if (changed) setCooldowns(next);
    }, 50);
    return () => clearInterval(id);
  }, []);

  const handleSelectHero = useCallback(
    (nextId) => {
      sound?.playSoftClick?.();
      setHeroId(nextId);
      onSelectHeroChange?.(nextId);
    },
    [sound, onSelectHeroChange]
  );

  const handleCastAbility = useCallback(
    (ability) => {
      const now = performance.now();
      if ((cooldownEndRef.current[ability.slot] || 0) > now) return;

      cooldownEndRef.current[ability.slot] = now + ability.cooldown * 1000;
      setCooldowns((prev) => ({ ...prev, [ability.slot]: ability.cooldown }));
      setActiveAbility(ability);

      if (ability.isUltimate) {
        sound?.playGiftChime?.();
      } else {
        sound?.playSparkle?.();
      }

      seqRef.current += 1;
      setActionRequest({
        token: seqRef.current,
        slot: ability.slot,
        clipName: ability.clipName,
        isUltimate: ability.isUltimate,
        color: ability.color || selectedHero.accentHex,
      });
    },
    [sound, selectedHero.accentHex]
  );

  const handleImpact = useCallback((info) => {
    setImpactEvent({
      token: performance.now(),
      clipName: info.clipName,
      isUltimate: Boolean(info.isUltimate),
      color: info.color,
    });
  }, []);

  const handleActionComplete = useCallback(() => {
    setActionDoneToken((n) => n + 1);
  }, []);

  return (
    <div className="r3f-showcase-shell">
      <ShowcaseCanvas
        hero={selectedHero}
        actionRequest={actionRequest}
        impactEvent={impactEvent}
        actionDoneToken={actionDoneToken}
        onImpact={handleImpact}
        onActionComplete={handleActionComplete}
      />

      <ShowcaseLoader heroName={selectedHero.name} />

      <HeroHudOverlay
        heroes={SHOWCASE_HEROES}
        selectedHero={selectedHero}
        activeAbility={activeAbility}
        cooldowns={cooldowns}
        participant={participant}
        onSelectHero={handleSelectHero}
        onCastAbility={handleCastAbility}
        onPlayArena={onPlayArena}
      />
    </div>
  );
}
