import { useEffect, type ReactNode } from 'react';
import { motion } from 'motion/react';

interface OverlayProps {
  onClose: () => void;
  children: ReactNode;
  className?: string;
  label?: string;
}

export function Overlay({ onClose, children, className = '', label }: OverlayProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <motion.div
      className={`overlay ${className}`}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {children}
    </motion.div>
  );
}
