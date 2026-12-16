/* Dot Matrix loader (https://dotmatrix.zzzzshawn.cloud), copied 2026-12-16. Custom license: use inside
   this app only. Never republish or re-export it as a standalone or reusable component. */

import type { CSSProperties } from "react";

import { DotMatrixBase } from "./dotmatrix-core.tsx";
import { useDotMatrixPhases } from "./dotmatrix-hooks.ts";
import { spiralInwardNormFromIndex, spiralInwardOrderValue } from "./dotmatrix-core.tsx";
import { usePrefersReducedMotion } from "./dotmatrix-hooks.ts";
import type { DotAnimationResolver, DotMatrixCommonProps } from "./dotmatrix-core.tsx";

export type DotmSquare3Props = DotMatrixCommonProps;

const animationResolver: DotAnimationResolver = ({ isActive, index, reducedMotion, phase }) => {
  if (!isActive) {
    return { className: "dmx-inactive" };
  }

  const order = spiralInwardOrderValue(index);
  const pathNorm = spiralInwardNormFromIndex(index);
  const style = { "--dmx-spiral-order": order } as CSSProperties;

  if (reducedMotion || phase === "idle") {
    return {
      style: {
        ...style,
        opacity: 0.16 + pathNorm * 0.78
      }
    };
  }

  return { className: "dmx-spiral-snake", style };
};

export function DotmSquare3({
  speed = 1.35,
  pattern = "full",
  animated = true,
  hoverAnimated = false,
  ...rest
}: DotmSquare3Props) {
  const reducedMotion = usePrefersReducedMotion();
  const { phase: matrixPhase, onMouseEnter, onMouseLeave } = useDotMatrixPhases({
    animated: Boolean(animated && !reducedMotion),
    hoverAnimated: Boolean(hoverAnimated && !reducedMotion),
    speed
  });

  return (
    <DotMatrixBase
      {...rest}
      size={rest.size ?? 36}
      dotSize={rest.dotSize ?? 5}
      speed={speed}
      pattern={pattern}
      animated={animated}
      phase={matrixPhase}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      reducedMotion={reducedMotion}
      animationResolver={animationResolver}
    />
  );
}
