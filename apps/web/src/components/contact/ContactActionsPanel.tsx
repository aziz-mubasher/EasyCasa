import type { ContactProduct } from '@/lib/contact-actions';

export type ContactActionLabels = {
  call: string;
  whatsapp: string;
  waCall: string;
  phone: string;
  hours: string;
  waHours: string;
  waNote: string;
  noDocs: string;
};

type Props = {
  product: ContactProduct;
  labels: ContactActionLabels;
  bookingHref: string;
  whatsappHref: string | null;
  waCallHref: string | null;
  telHref: string | null;
  onCall: () => void;
  onWhatsapp: () => void;
  onWaCall: () => void;
  onPhone: () => void;
};

function WhatsAppIcon() {
  return (
    <svg className="ca-wa-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M4 5.5A3.5 3.5 0 0 1 7.5 2h9A3.5 3.5 0 0 1 20 5.5v8A3.5 3.5 0 0 1 16.5 17H9l-4.2 3.2A.8.8 0 0 1 3.5 19.5V5.5Z"
      />
    </svg>
  );
}

/** Visible actions. WhatsApp is omitted when there is no allowed number. */
export function ContactActionsPanel({
  product,
  labels,
  bookingHref,
  whatsappHref,
  waCallHref,
  telHref,
  onCall,
  onWhatsapp,
  onWaCall,
  onPhone,
}: Props) {
  return (
    <>
      <div className="ca-row">
        <a className="ca-link" href={bookingHref} data-ec-contact="1" data-testid="contact-call" onClick={onCall}>
          {labels.call}
        </a>
        {whatsappHref ? (
          <a
            className="ca-link ca-link--wa"
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            data-ec-contact="1"
            data-testid="contact-whatsapp"
            onClick={onWhatsapp}
          >
            <WhatsAppIcon />
            {labels.whatsapp}
          </a>
        ) : null}
        {waCallHref ? (
          <a
            className="ca-link ca-link--wa"
            href={waCallHref}
            target="_blank"
            rel="noopener noreferrer"
            data-ec-contact="1"
            data-testid="contact-wa-call"
            onClick={onWaCall}
          >
            {labels.waCall}
          </a>
        ) : null}
        {telHref ? (
          <a className="ca-link ca-link--phone" href={telHref} data-ec-contact="1" data-testid="contact-phone" onClick={onPhone}>
            {labels.phone}
          </a>
        ) : null}
      </div>
      <p className="ca-hours">{labels.hours}</p>
      {whatsappHref || waCallHref ? <p className="ca-note">{labels.waHours}</p> : null}
      {whatsappHref ? <p className="ca-note">{labels.waNote}</p> : null}
      {whatsappHref && product === 'easy_legenda' ? <p className="ca-note">{labels.noDocs}</p> : null}
    </>
  );
}
