'use client';

import { Tooltip } from '@base-ui/react/tooltip';
import { MotionConfig } from 'motion/react';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <Tooltip.Provider delay={350} timeout={400}>
        {children}
      </Tooltip.Provider>
    </MotionConfig>
  );
}
