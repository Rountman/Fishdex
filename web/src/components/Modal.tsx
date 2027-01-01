import { useId, type ReactNode } from 'react';
import { useModal } from '../hooks/useModal';
import { useI18n } from '../i18n/context';
import styles from './Modal.module.css';

type Props = {
  open: boolean;
  onClose: () => void;
  /** Small caps line above the title (the section it comes from). */
  kicker?: string;
  title: ReactNode;
  /** One line under the title (a count, a source). */
  sub?: ReactNode;
  children: ReactNode;
  /** small = a few lines and a button (460 px), narrow = a table (720 px), wide = a card grid (1180 px). */
  size?: 'small' | 'narrow' | 'wide';
};

/**
 * A large sheet over the page for lists too long to unfold in place (the whole "Kam dnes na ryby"
 * ranking, one player's backyard). Native <dialog>: Esc, a click beside it or × closes it.
 * Children mount only while it is open.
 */
export function Modal({ open, onClose, kicker, title, sub, children, size = 'wide' }: Props) {
  const ref = useModal(open, onClose);
  const titleId = useId();
  const { t } = useI18n();

  return (
    <dialog ref={ref} className={styles.dialog} data-size={size} aria-labelledby={titleId}>
      {open && (
        <div className={styles.sheet}>
          <header className={styles.head}>
            {kicker && <p className={styles.kicker}>{kicker}</p>}
            <h2 id={titleId} className={styles.title}>{title}</h2>
            {sub && <p className={styles.sub}>{sub}</p>}
            <button type="button" className={`icon-btn icon-btn--close ${styles.close}`} aria-label={t.close} onClick={onClose}>×</button>
          </header>
          <div className={styles.body}>{children}</div>
        </div>
      )}
    </dialog>
  );
}
