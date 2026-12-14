import { useState } from 'react';

interface OptionImageProps {
  url: string | null | undefined;
  alt?: string;
  className?: string;
}

export function OptionImage({ url, alt = 'Option image', className = '' }: OptionImageProps) {
  const [failed, setFailed] = useState(false);

  if (!url) return null;

  if (failed) {
    return (
      <span className="block text-xs text-ink-400 italic mt-1 dark:text-ink-500">Image unavailable</span>
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={[
        // bg intentionally omitted/left to context — option thumbnails are
        // small diagrams also authored assuming a white backdrop.
        'block mt-1.5 max-h-36 max-w-full rounded-lg object-contain bg-white dark:border dark:border-ink-700',
        className,
      ].join(' ').trim()}
    />
  );
}
