import { useId } from 'react';
import type { PrivacyPolicy } from '../lib/privacyPolicy';

interface PrivacyConsentProps {
  policy: PrivacyPolicy;
  acceptedVersion: string | null;
  onChange: (version: string | null) => void;
  disabled: boolean;
}

export function PrivacyConsent({ policy, acceptedVersion, onChange, disabled }: PrivacyConsentProps) {
  const id = useId();
  return (
    <div className="flex items-start gap-2.5 text-sm leading-relaxed text-[#33261D]">
      <input
        id={id}
        type="checkbox"
        required
        disabled={disabled}
        checked={acceptedVersion === policy.version}
        onChange={(event) => onChange(event.target.checked ? policy.version : null)}
        className="mt-1 size-4 shrink-0 accent-[#E2A69B]"
      />
      <div>
        <label htmlFor={id} className="cursor-pointer">
          Соглашаюсь на обработку персональных данных для оформления заказа.
        </label>{' '}
        <a
          href={`/?page=privacy&version=${encodeURIComponent(policy.version)}`}
          target="_blank"
          rel="noopener"
          className="underline"
        >
          Политика конфиденциальности, версия {policy.version}
        </a>
      </div>
    </div>
  );
}
