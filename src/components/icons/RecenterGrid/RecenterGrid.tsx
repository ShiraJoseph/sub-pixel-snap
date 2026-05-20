import { h, JSX } from 'preact';

export const RecenterGridIcon = (props: JSX.SVGAttributes<SVGSVGElement>): JSX.Element => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
    <path d="M20 8V5C20 4.5 19.5 4 19 4H16" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M8 4H5C4.5 4 4 4.5 4 5V8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M4 16V19C4 19.5 4.5 20 5 20H8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M16 20H19C19.5 20 20 19.5 20 19V16" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M12 8V16M8 12H16M8 8H16V16H8V8Z" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
