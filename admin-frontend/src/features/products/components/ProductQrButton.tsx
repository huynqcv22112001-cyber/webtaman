import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { QRCodeCanvas } from 'qrcode.react';
import { Button, CloseIcon, DownloadIcon, ExternalLinkIcon, QrIcon } from '@/shared/components';
import type { AdminProductSummaryDto } from '@/shared/types';
import { productQrUrl } from '@/shared/utils/storefront';
import styles from './ProductQrButton.module.css';

interface ProductQrProps {
  product: Pick<AdminProductSummaryDto, 'id' | 'sku' | 'name' | 'saleStatus' | 'isPurchasable'>;
}

export function ProductQrButton({ product }: ProductQrProps) {
  const [open, setOpen] = useState(false);
  const unavailable = !product.id || product.saleStatus === 'Discontinued';
  const label = unavailable ? 'Sản phẩm chưa hiển thị trên cửa hàng' : `Mã QR cho ${product.name}`;

  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        leftIcon={<QrIcon size={15} />}
        title={label}
        aria-label={label}
        aria-haspopup="dialog"
        disabled={unavailable}
        onClick={() => setOpen(true)}
      >
        Mã QR
      </Button>
      {open && !unavailable && createPortal(
        <ProductQrDialog product={product} onDismiss={() => setOpen(false)} />,
        document.body,
      )}
    </>
  );
}

function ProductQrDialog({ product, onDismiss }: ProductQrProps & { onDismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const headingId = useId();
  const url = productQrUrl(product.id);

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  function download() {
    if (!canvas.current) return;
    const link = document.createElement('a');
    link.href = canvas.current.toDataURL('image/png');
    link.download = `QR-${(product.sku || product.id).replace(/[^\w.-]+/g, '-')}.png`;
    link.click();
  }

  return (
    <dialog
      className={styles.dialog}
      ref={dialog}
      aria-labelledby={headingId}
      onCancel={onDismiss}
      onClick={(event) => {
        if (event.target === event.currentTarget) onDismiss();
      }}
    >
      <div className={styles.body}>
        <header>
          <h2 id={headingId}><QrIcon size={20} /> Mã QR sản phẩm</h2>
          <button type="button" aria-label="Đóng" onClick={onDismiss}><CloseIcon /></button>
        </header>
        <div className={styles.identity}>
          <p>{product.name}</p>
          <span>{product.sku}</span>
        </div>
        <div className={styles.code}>
          <QRCodeCanvas
            ref={canvas}
            value={url}
            size={900}
            style={{ width: '100%', height: 'auto' }}
            level="M"
            marginSize={4}
            role="img"
            aria-label={`Mã QR mở ${product.name} trên cửa hàng`}
          />
        </div>
        <p className={styles.hint}>
          {product.isPurchasable
            ? 'Khách quét mã để xem và mua sản phẩm.'
            : 'Khách có thể xem sản phẩm nhưng hiện chưa thể đặt mua.'}
        </p>
        <a className={styles.link} href={url} target="_blank" rel="noopener noreferrer">
          Mở trang sản phẩm <ExternalLinkIcon size={14} />
        </a>
        <Button size="lg" fullWidth leftIcon={<DownloadIcon />} onClick={download}>
          Tải mã QR (PNG)
        </Button>
      </div>
    </dialog>
  );
}
