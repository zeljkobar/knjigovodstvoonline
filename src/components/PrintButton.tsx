"use client";

type PrintButtonProps = {
  label?: string;
  pdfHref?: string;
};

export function PrintButton({ label = "Stampaj", pdfHref }: PrintButtonProps) {
  return (
    <>
    <button className="print-button" type="button" onClick={() => window.print()}>
      {label}
    </button>
    {pdfHref ? <a className="print-button" href={pdfHref}>Preuzmi PDF</a> : null}
    </>
  );
}
