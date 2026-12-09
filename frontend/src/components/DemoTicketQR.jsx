import { useEffect, useState } from "react";
import QRCode from "qrcode";

export default function TicketQR({
  reference,
  code,
  demo = false,
  disabled = false,
}) {
  const [result, setResult] = useState(null);

  const hasReference =
    typeof reference === "string" && reference.trim().length > 0;

  const content = demo ? `RIO THEATERS DEMO TICKET\n${reference}` : code;

  const canGenerate =
    !disabled &&
    hasReference &&
    typeof content === "string" &&
    content.trim().length > 0;

  useEffect(() => {
    if (!canGenerate) return;

    let active = true;

    QRCode.toDataURL(content, {
      type: "image/png",
      width: 640,
      margin: 4,
      errorCorrectionLevel: "M",
      color: {
        dark: "#000000",
        light: "#ffffff",
      },
    })
      .then((url) => {
        if (active) setResult({ content, url });
      })
      .catch(() => {
        if (active) setResult({ content, url: null });
      });

    return () => {
      active = false;
    };
  }, [content, canGenerate]);

  if (disabled) {
    return (
      <p className="customer-ticket-note">
        QR download is unavailable for cancelled bookings or screenings.
      </p>
    );
  }

  if (!canGenerate) {
    return (
      <p className="customer-ticket-note">
        QR ticket unavailable. Keep your booking reference.
      </p>
    );
  }

  const currentResult = result?.content === content ? result : null;
  const safeReference = reference.replace(/[^a-zA-Z0-9_-]/g, "-");
  const filename = `rio-${demo ? "demo-" : ""}ticket-${safeReference}.png`;

  return (
    <section
      className="customer-ticket-qr"
      aria-label={`QR ticket for booking ${reference}`}
    >
      <div className="customer-ticket-qr-image">
        {currentResult?.url ? (
          <img
            src={currentResult.url}
            alt={`Ticket QR for booking ${reference}`}
            width={200}
            height={200}
          />
        ) : currentResult ? (
          <p role="alert">
            The QR could not be generated. Keep your booking reference.
          </p>
        ) : (
          <p role="status">Generating QR code…</p>
        )}
      </div>

      <div className="customer-ticket-qr-information">
        <h3>{demo ? "Your demo QR ticket" : "Your admission ticket"}</h3>
        <p className="customer-ticket-qr-reference">{reference}</p>
        <p className="customer-ticket-note">
          One QR covers all seats in this booking.
        </p>

        {demo && (
          <p className="customer-ticket-note">
            Demo ticket for simulated bookings.
          </p>
        )}

        {currentResult?.url && (
          <a
            className="customer-ticket-download"
            href={currentResult.url}
            download={filename}
          >
            Download QR <span aria-hidden="true">↓</span>
          </a>
        )}
      </div>
    </section>
  );
}