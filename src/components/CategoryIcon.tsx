import React from 'react';
import {
  BrickWall,
  DoorOpen,
  Info,
  Package,
  PaintBucket,
  Sprout,
  Zap,
} from 'lucide-react';
import type { CategoryVisualKey } from '../shared/categoryVisuals';

interface CategoryIconProps {
  visualKey: CategoryVisualKey;
  className?: string;
}

export const CategoryIcon: React.FC<CategoryIconProps> = ({
  visualKey,
  className = 'w-6 h-6',
}) => {
  switch (visualKey) {
    case 'doors':
      return <DoorOpen className={className} strokeWidth={1.75} />;

    case 'fasteners':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M14.5 4.5a3.5 3.5 0 0 1 5 5l-1.8 1.8-5-5 1.8-1.8Z" />
          <path d="m14.2 8.2-7.9 7.9-.8 3.4 3.4-.8 7.9-7.9" />
          <path d="m9.5 12.9 2.6 2.6" />
          <path d="m11.5 10.9 2.6 2.6" />
        </svg>
      );

    case 'plumbing':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M8 4h6" />
          <path d="M11 4v3" />
          <path d="M3 10h11a4 4 0 0 1 4 4v1h-3v-1a1 1 0 0 0-1-1H3v-3Z" />
          <path d="M16.5 18.5a1.5 1.5 0 1 0 3 0c0-1-1.5-2.5-1.5-2.5s-1.5 1.5-1.5 2.5Z" />
        </svg>
      );

    case 'tools':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.1-3.1a5 5 0 0 1-6.9 6.9l-6.6 6.6a2 2 0 1 1-2.8-2.8l6.6-6.6a5 5 0 0 1 6.9-6.9l-3.3 2.9Z" />
          <path d="m4.5 4.5 4.2 4.2" />
          <path d="m15.3 15.3 4.2 4.2" />
        </svg>
      );

    case 'paint':
      return <PaintBucket className={className} strokeWidth={1.75} />;

    case 'abrasives':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <circle cx="15" cy="9" r="5" />
          <circle cx="15" cy="9" r="1.5" />
          <path d="M11.4 12.6 5.2 18.8a1.8 1.8 0 0 1-2.5-2.5l6.2-6.2" />
          <path d="M9.5 6.5a6.5 6.5 0 0 1 8 8" />
        </svg>
      );

    case 'construction':
      return <BrickWall className={className} strokeWidth={1.75} />;

    case 'agriculture':
      return <Sprout className={className} strokeWidth={1.75} />;

    case 'cleaning':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="m19 5-7.5 7.5" />
          <path d="M9.2 10.2 13.8 14.8l-5.6 5.6-4.6-4.6 5.6-5.6Z" />
          <path d="m5.3 18.7 2-2" />
          <path d="m7.3 20.7 2-2" />
        </svg>
      );

    case 'electrical':
      return <Zap className={className} strokeWidth={1.75} />;

    case 'other':
      return <Info className={className} strokeWidth={1.75} />;

    default:
      return <Package className={className} strokeWidth={1.75} />;
  }
};
