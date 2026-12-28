// All artwork is decorative. Counts and statuses are plain text in the dashboard.
export function MetricArt({ kind }: { kind: "companies" | "team" | "clients" }) {
  return (
    <svg viewBox="0 0 132 96" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <g fill="currentColor" stroke="none">
        <circle cx="67" cy="51" r="42" opacity=".065" />
        <circle cx="67" cy="51" r="32" opacity=".055" />
        <circle cx="109" cy="29" r="2" opacity=".55" />
        <circle cx="25" cy="62" r="2.5" opacity=".35" />
      </g>
      <path opacity=".5" d="M24 30h6m-3-3v6m81 24h8m-4-4v8M9 79h7m5 0h90m5 0h7" />
      {kind === "companies" && <>
        <path fill="var(--surface)" d="M50 79V22l28-5v62zM78 39h17v40H78M33 79V44l17-5v40z" />
        <path fill="currentColor" fillOpacity=".15" d="M78 39h17v40H78M33 79V44l17-5v40z" />
        <path strokeWidth="2.6" d="M58 30h3m6 0h3M58 39h3m6 0h3M58 48h3m6 0h3M58 57h3m6 0h3M40 52h3m-3 8h3m-3 8h3m42-20h3m-3 8h3m-3 8h3" />
        <path fill="currentColor" fillOpacity=".25" d="M59 79V67h10v12z" />
      </>}
      {kind === "team" && <>
        <g fill="currentColor" fillOpacity=".14">
          <circle cx="42" cy="43" r="9" /><circle cx="90" cy="43" r="9" />
          <path d="M52 59c-10-6-24-1-24 12v3h15m37-15c10-6 24-1 24 12v3H89" />
        </g>
        <g fill="var(--surface)">
          <circle cx="66" cy="35" r="13" />
          <path d="M44 79v-5a22 20 0 0 1 44 0v5Z" />
        </g>
        <path fill="currentColor" fillOpacity=".12" d="m56 57 10 10 10-10m-10 10v12" />
      </>}
      {kind === "clients" && <>
        <rect x="34" y="39" width="64" height="40" rx="5" fill="var(--surface)" />
        <path d="M54 39v-7q0-5 5-5h14q5 0 5 5v7m-19 0v-7h14v7" />
        <path d="M34 52q32 13 64 0v22a5 5 0 0 1-5 5H39a5 5 0 0 1-5-5Z" fill="currentColor" fillOpacity=".16" />
        <rect x="61" y="54" width="10" height="10" rx="2" fill="var(--surface)" />
        <path d="M44 67v4m44-4v4" />
      </>}
    </svg>
  );
}

const paths = {
  users: "M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M8.5 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8Zm8 1a4 4 0 0 1 0 7.5m1 4A4 4 0 0 1 22 20v1",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  next: "m9 6 6 6-6 6",
  journal: "M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4",
  kuf: "M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4",
  kif: "M12 15V3m-5 5 5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4",
  done: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM8 12l3 3 5-6",
  locked: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3",
  company: "M3 21h18M5 21V4h10v17m0-12h4v12M9 8h2m-2 4h2m-2 9v-5h2v5",
  cloud: "M7 19a5 5 0 0 1-1-10 7 7 0 0 1 13 2 4 4 0 0 1-1 8Z"
};

export function DashboardIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}
