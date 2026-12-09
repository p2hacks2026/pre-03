import { useEffect, useRef, useState } from 'react';
import { TIME_SCALES } from './config';
import { calcCircularSpeed } from './physics/orbit';
import { initSimulation, stepSimulation, type SimulationState } from './physics/simulation';
import type { CelestialBody, Vec3 } from './types';

export function useSimulation(bodies: CelestialBody[], active: boolean) {
  const [state, setState] = useState<SimulationState | null>(null);
  const current = useRef<SimulationState | null>(null);
  const [playing, setPlaying] = useState(false);
  const [scale, setScale] = useState<(typeof TIME_SCALES)[number]>(1);

  useEffect(() => {
    if (!active || !playing) return;
    let frame: number;
    let previous: number | undefined;
    function advance(now: number) {
      if (previous !== undefined && current.current) {
        const { nextState } = stepSimulation(current.current, bodies, (now - previous) / 1000, scale);
        current.current = nextState;
        setState(nextState);
      }
      previous = now;
      frame = requestAnimationFrame(advance);
    }
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [active, bodies, playing, scale]);

  function reset(initialBodies?: CelestialBody[]) {
    current.current = initialBodies ? initSimulation(initialBodies) : null;
    setState(current.current);
    setPlaying(false);
    setScale(1);
  }

  function changeSpeed(body: CelestialBody, ratio: number) {
    const session = current.current;
    const primary = session?.bodies[0];
    if (!session || !primary) return;
    const speed = calcCircularSpeed(primary.mass, body.distance) * ratio;
    const next = {
      ...session,
      bodies: session.bodies.map((sim) => {
        if (sim.id !== body.id || !sim.alive) return sim;
        const relative = sim.velocity.map((value, index) => value - primary.velocity[index]);
        const length = Math.hypot(...relative);
        const dx = sim.position[0] - primary.position[0];
        const dz = sim.position[2] - primary.position[2];
        const distance = Math.hypot(dx, dz);
        const direction = length > 0 ? relative.map((value) => value / length) : distance > 0 ? [dz / distance, 0, -dx / distance] : [0, 0, -1];
        const velocity = direction.map((value, index) => primary.velocity[index] + value * speed) as Vec3;
        return { ...sim, velocity };
      }),
    };
    current.current = next;
    setState(next);
  }

  return { state, reset, playing, setPlaying, scale, setScale, changeSpeed };
}
