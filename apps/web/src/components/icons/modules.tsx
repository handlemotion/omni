import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function Mark({ children, ...props }: IconProps) {
  return (
    <svg
      data-slot="icon"
      width="15"
      height="15"
      viewBox="0 0 15 15"
      fill="none"
      aria-hidden
      {...props}
    >
      {children}
    </svg>
  );
}

/** Mail's mark. */
export const IconEnvelopeFlat = (props: IconProps) => (
  <Mark {...props}>
    <path
      className="fill-mark-mail-tint"
      d="M3,13c-1.104,0 -2,-0.895 -2,-2v-6c0,-1.104 0.895,-2 2,-2h9c1.104,0 2,0.895 2,2v6c0,1.104 -0.895,2 -2,2z"
    />
    <path
      className="fill-mark-mail"
      d="M1.634,3.538c0.357,-0.334 0.837,-0.538 1.365,-0.538h9c0.527,0 1.008,0.204 1.365,0.538l-5.865,5.711z"
    />
  </Mark>
);

/** Drive's mark. */
export const IconFolderFlat = (props: IconProps) => (
  <Mark {...props}>
    <path
      className="fill-mark-drive"
      d="M1.020,4.978c-0.013,-0.074 -0.020,-0.150 -0.020,-0.228v-1.5c0,-0.690 0.559,-1.25 1.25,-1.25h3.5c0.690,0 1.25,0.559 1.25,1.25v0.25h5.25c0.966,0 1.75,0.783 1.75,1.75v6c0,0.966 -0.783,1.75 -1.75,1.75h-9.5c-0.966,0 -1.75,-0.783 -1.75,-1.75v-6c0,-0.092 0.007,-0.182 0.020,-0.271z"
    />
    <path
      className="fill-mark-drive-tint"
      d="M2.75,13c-0.966,0 -1.75,-0.783 -1.75,-1.75v-4c0,-0.966 0.783,-1.75 1.75,-1.75h9.5c0.966,0 1.75,0.783 1.75,1.75v4c0,0.966 -0.783,1.75 -1.75,1.75z"
    />
  </Mark>
);

/** Pages' mark. */
export const IconDocumentFlat = (props: IconProps) => (
  <Mark {...props}>
    <path
      className="fill-mark-pages-tint"
      d="M5,14c-1.104,0 -2,-0.895 -2,-2v-9c0,-1.104 0.895,-2 2,-2h5c1.104,0 2,0.895 2,2v9c0,1.104 -0.895,2 -2,2z"
    />
    <path
      className="fill-mark-pages"
      d="M4.5,4.75c0,-0.414 0.335,-0.75 0.75,-0.75h4.5c0.414,0 0.75,0.335 0.75,0.75c0,0.414 -0.335,0.75 -0.75,0.75h-4.5c-0.414,0 -0.75,-0.335 -0.75,-0.75zM4.5,7.25c0,-0.414 0.335,-0.75 0.75,-0.75h4.5c0.414,0 0.75,0.335 0.75,0.75c0,0.414 -0.335,0.75 -0.75,0.75h-4.5c-0.414,0 -0.75,-0.335 -0.75,-0.75zM4.5,9.75c0,-0.414 0.335,-0.75 0.75,-0.75h2.5c0.414,0 0.75,0.335 0.75,0.75c0,0.414 -0.335,0.75 -0.75,0.75h-2.5c-0.414,0 -0.75,-0.335 -0.75,-0.75z"
    />
  </Mark>
);

/** Calendar's mark. */
export const IconCalendarFlat = (props: IconProps) => (
  <Mark {...props}>
    <path
      className="fill-mark-calendar-tint"
      d="M3,14c-1.104,0 -2,-0.895 -2,-2v-7c0,-1.104 0.895,-2 2,-2h9c1.104,0 2,0.895 2,2v7c0,1.104 -0.895,2 -2,2z"
    />
    <path
      className="fill-mark-calendar"
      d="M1,6v-1c0,-1.104 0.895,-2 2,-2h0.75v-1.75c0,-0.414 0.335,-0.75 0.75,-0.75c0.414,0 0.75,0.335 0.75,0.75v1.75h4.5v-1.75c0,-0.414 0.335,-0.75 0.75,-0.75c0.414,0 0.75,0.335 0.75,0.75v1.75h0.75c1.104,0 2,0.895 2,2v1z"
    />
  </Mark>
);

/** Meetings' mark. */
export const IconMicrophoneFlat = (props: IconProps) => (
  <Mark {...props}>
    <path
      className="fill-mark-meetings-tint"
      d="M7.5,9c-1.380,0 -2.5,-1.119 -2.5,-2.5v-3c0,-1.380 1.119,-2.5 2.5,-2.5v0c1.380,0 2.5,1.119 2.5,2.5v3c0,1.380 -1.119,2.5 -2.5,2.5z"
    />
    <path
      className="fill-mark-meetings"
      d="M2 6.75a.75.75 0 0 1 1.5 0a4 4 0 0 0 8 0a.75.75 0 0 1 1.5 0a5.5 5.5 0 0 1-4.75 5.449v1.551a.75.75 0 0 1-1.5 0v-1.551a5.5 5.5 0 0 1-4.75-5.449z"
    />
  </Mark>
);
