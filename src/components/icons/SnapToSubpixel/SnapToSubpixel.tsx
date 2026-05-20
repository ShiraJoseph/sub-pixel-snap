import { h, JSX } from 'preact';

export const SnapToSubpixelIcon = (props: JSX.SVGAttributes<SVGSVGElement>): JSX.Element => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
    <path d="M9 5H5V9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M12 2V9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    <path d="M15 5H19V9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M15 12H22" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    <path d="M12 15V22" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    <path d="M9 19H5V15" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M2 12H9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
  </svg>
);
