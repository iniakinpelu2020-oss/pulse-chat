import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { XIcon, CheckIcon } from './Icons';

interface Props {
  file: File;
  onCancel: () => void;
  onDone: (file: File) => void;
}

export function MediaEditor({ file, onCancel, onDone }: Props) {
  const [rotation, setRotation] = useState(0);
  const [scale, setScale] = useState(1);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [src, setSrc] = useState<string>('');

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function apply() {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    const canvas = document.createElement('canvas');
    const rad = (rotation * Math.PI) / 180;
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    // compute bounding box after rotation
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    canvas.width = Math.round(w * cos + h * sin);
    canvas.height = Math.round(w * sin + h * cos);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rad);
    ctx.scale(scale, scale);
    ctx.drawImage(img, -w / 2, -h / 2);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const edited = new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
      onDone(edited);
    }, 'image/jpeg', 0.92);
  }

  return (
    <AnimatePresence>
      <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <motion.div className="glass modal-card" style={{ maxWidth: 480 }} initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <h3 style={{ margin: 0 }}>Edit photo</h3>
            <button type="button" className="icon-button" onClick={onCancel} aria-label="Close"><XIcon size={18} /></button>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', background: '#000', borderRadius: 8, overflow: 'hidden' }}>
            {src && (
              <img
                ref={imgRef}
                src={src}
                alt="edit"
                style={{ maxWidth: '100%', maxHeight: 360, transform: `rotate(${rotation}deg) scale(${scale})`, transition: 'transform 0.2s' }}
              />
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost" onClick={() => setRotation((r) => (r - 90 + 360) % 360)}>Rotate left</button>
            <button type="button" className="btn btn-ghost" onClick={() => setRotation((r) => (r + 90) % 360)}>Rotate right</button>
            <button type="button" className="btn btn-ghost" onClick={() => setScale((s) => (s === 1 ? 1.2 : 1))}>Zoom</button>
          </div>
          <div className="modal-actions" style={{ marginTop: 12 }}>
            <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={() => void apply()}>
              <CheckIcon size={16} /> Use photo
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}