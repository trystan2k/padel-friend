import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState } from 'react';
import { Card } from '../../components/ui/Card/Card';
import { IconButtonAnchor } from '../../components/ui/IconButton/IconButtonLink';
import { Icon } from '../../components/ui/Icon/Icon';
import { venueCardStyles as s } from './venue-card.styles';

type VenueCardProps = {
  name: string;
  address?: string | null;
  photoUrl?: string | null;
  /** The label names the venue and says that it opens a new tab. */
  directions?: { href: string; label: string };
  /** Heading level in the caller's outline. */
  level: 2 | 3;
};

/** Where the match is (frame h4lZoj). */
export function VenueCard({ name, address, photoUrl, directions, level }: VenueCardProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const photo = useRef<HTMLImageElement>(null);
  const Heading = `h${level}` as const;

  // A server-rendered photo can fail before hydration, when no error event reaches React.
  useEffect(() => {
    const image = photo.current;
    if (image?.complete && image.naturalWidth === 0) {
      image.decode?.().catch(() => setFailedUrl(photoUrl ?? null));
    }
  }, [photoUrl]);

  return (
    <Card xstyle={s.card}>
      {photoUrl && photoUrl !== failedUrl && (
        <img
          ref={photo}
          src={photoUrl}
          // Decorative: the venue's name is right below.
          alt=""
          onError={() => setFailedUrl(photoUrl)}
          {...stylex.props(s.photo)}
        />
      )}
      <div {...stylex.props(s.details)}>
        <div {...stylex.props(s.text)}>
          <Heading {...stylex.props(s.name)}>{name}</Heading>
          {address && <p {...stylex.props(s.address)}>{address}</p>}
        </div>
        {directions && (
          <IconButtonAnchor
            href={directions.href}
            target="_blank"
            rel="noopener noreferrer"
            label={directions.label}
            icon={<Icon name="navigation" />}
          />
        )}
      </div>
    </Card>
  );
}
