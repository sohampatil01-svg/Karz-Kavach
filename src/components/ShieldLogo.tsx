import { useState } from 'react';

interface ShieldLogoProps {
  className?: string;
}

export function ShieldLogo({ className = 'w-8 h-8' }: ShieldLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <svg
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <path
          d="M16 2.5L4.5 7.2V15.5C4.5 22.8 9.4 28.2 16 30C22.6 28.2 27.5 22.8 27.5 15.5V7.2L16 2.5Z"
          fill="#0E5A71"
        />
        <path
          d="M12.2 11.4H19.8M12.2 14.9H19.8M16 11.4C17.6 11.4 18.6 12.4 18.6 13.7C18.6 15.1 17.4 16.2 15.6 16.2H12.4L17.9 21.4"
          stroke="#F59E0B"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <img
      src="/logo.png"
      alt="Karz Kavach shield rupee logo"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${className} object-contain`}
    />
  );
}
