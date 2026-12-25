import { baitImage } from '../data';
import type { Bait } from '../i18n/dictionaries';

/** Decorative: the bait's name always stands next to it. */
export const BaitIcon = ({ bait, className }: { bait: Bait; className?: string }) => (
  <img src={baitImage(bait)} alt="" width={64} height={64} className={className} loading="lazy" decoding="async" />
);
