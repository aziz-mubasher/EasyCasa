import { ContactActionsWidget } from './ContactActionsWidget';
import {
  contactActionsEnabled,
  contactWaCallEnabled,
  readContactChannels,
  type ContactPageType,
  type ContactProduct,
} from '@/lib/contact-actions';

function channels() {
  return readContactChannels({
    wa: process.env.NEXT_PUBLIC_EC_WA_NUMBER,
    phone: process.env.NEXT_PUBLIC_EC_PHONE,
  });
}

/** Floating launcher. Renders nothing unless CONTACT_ACTIONS_ENABLED=true. */
export function ContactActionsFloat() {
  if (!contactActionsEnabled()) return null;
  const { waDigits, phoneDigits } = channels();
  return (
    <ContactActionsWidget
      placement="float"
      waDigits={waDigits}
      phoneDigits={phoneDigits}
      waCallEnabled={contactWaCallEnabled()}
    />
  );
}

/** Inline pair at the end of a named public page. Same flag. */
export function ContactActionsInline({
  pageType,
  product,
}: {
  pageType: ContactPageType;
  product: ContactProduct;
}) {
  if (!contactActionsEnabled()) return null;
  const { waDigits, phoneDigits } = channels();
  return (
    <ContactActionsWidget
      placement="inline"
      pageType={pageType}
      product={product}
      waDigits={waDigits}
      phoneDigits={phoneDigits}
      waCallEnabled={contactWaCallEnabled()}
    />
  );
}
