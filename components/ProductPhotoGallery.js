"use client";

import Image from "next/image";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function ProductPhotoGallery({ images, productName, price }) {
  const validImages = useMemo(
    () => (Array.isArray(images) ? images.filter((src) => typeof src === "string" && src.trim().length > 0) : []),
    [images]
  );

  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const triggerRef = useRef(null);

  if (validImages.length === 0) {
    return null;
  }

  const label = productName || "Produit Konect";
  const count = validImages.length;
  const hasMultiple = count > 1;
  const safeIndex = activeIndex < count ? activeIndex : 0;

  function showPrevious() {
    setActiveIndex((current) => (current - 1 + count) % count);
  }

  function showNext() {
    setActiveIndex((current) => (current + 1) % count);
  }

  function openLightbox(triggerEl) {
    triggerRef.current = triggerEl || null;
    setLightboxOpen(true);
  }

  function closeLightbox() {
    setLightboxOpen(false);
    const returnFocusEl = triggerRef.current;
    if (returnFocusEl && typeof returnFocusEl.focus === "function") {
      requestAnimationFrame(() => returnFocusEl.focus());
    }
  }

  return (
    <div className="group relative h-48 w-full overflow-hidden bg-zinc-950">
      <button
        type="button"
        onClick={(e) => openLightbox(e.currentTarget)}
        aria-label={
          hasMultiple
            ? `Ouvrir la galerie photo de ${label} (${safeIndex + 1} sur ${count})`
            : `Agrandir la photo de ${label}`
        }
        className="relative block h-full w-full cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-orange-500"
      >
        <Image
          src={validImages[safeIndex]}
          alt={hasMultiple ? `${label} — photo ${safeIndex + 1} sur ${count}` : label}
          fill
          sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw"
          className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </button>

      {hasMultiple ? (
        <>
          <button
            type="button"
            onClick={showPrevious}
            aria-label={`Photo précédente de ${label}`}
            className="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white backdrop-blur-sm transition hover:bg-black/85 focus-visible:outline-2 focus-visible:outline-orange-500 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
          >
            <ChevronLeftIcon className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={showNext}
            aria-label={`Photo suivante de ${label}`}
            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white backdrop-blur-sm transition hover:bg-black/85 focus-visible:outline-2 focus-visible:outline-orange-500 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
          >
            <ChevronRightIcon className="h-4 w-4" />
          </button>

          <div
            className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-full bg-black/60 px-2 py-1.5 backdrop-blur-sm"
            role="group"
            aria-label={`Sélectionner une photo de ${label}`}
          >
            {validImages.map((src, index) => {
              const isCurrent = index === safeIndex;
              return (
                <button
                  key={`${src}-${index}`}
                  type="button"
                  onClick={() => setActiveIndex(index)}
                  aria-label={`Photo ${index + 1} sur ${count}`}
                  aria-pressed={isCurrent}
                  className={`h-1.5 rounded-full transition-all focus-visible:outline-2 focus-visible:outline-orange-500 ${
                    isCurrent ? "w-4 bg-orange-400" : "w-1.5 bg-white/60 hover:bg-white"
                  }`}
                />
              );
            })}
          </div>

          <button
            type="button"
            onClick={(e) => openLightbox(e.currentTarget)}
            aria-label={`Voir les ${count} photos de ${label} en grand`}
            className="absolute bottom-2 right-2 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/75 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm transition hover:border-orange-400/70 hover:bg-black/90 focus-visible:outline-2 focus-visible:outline-orange-500"
          >
            <GalleryIcon className="h-3.5 w-3.5 text-orange-400" />
            <span>
              {safeIndex + 1}/{count}
            </span>
          </button>
        </>
      ) : (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white/90 opacity-0 backdrop-blur-sm transition group-hover:opacity-100"
        >
          <ExpandIcon className="h-3.5 w-3.5" />
        </span>
      )}

      {lightboxOpen && (
        <PhotoLightbox
          images={validImages}
          activeIndex={safeIndex}
          onSelectIndex={setActiveIndex}
          onClose={closeLightbox}
          productName={label}
          price={price}
        />
      )}
    </div>
  );
}

function PhotoLightbox({ images, activeIndex, onSelectIndex, onClose, productName, price }) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);
  const touchStartX = useRef(null);
  const count = images.length;
  const hasMultiple = count > 1;

  const goPrevious = useCallback(() => {
    onSelectIndex((current) => (current - 1 + count) % count);
  }, [count, onSelectIndex]);

  const goNext = useCallback(() => {
    onSelectIndex((current) => (current + 1) % count);
  }, [count, onSelectIndex]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleKeyDown(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }

      if (hasMultiple && e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
        return;
      }

      if (hasMultiple && e.key === "ArrowLeft") {
        e.preventDefault();
        goPrevious();
        return;
      }

      if (e.key === "Tab" && dialogRef.current) {
        const focusable = Array.from(dialogRef.current.querySelectorAll(FOCUSABLE_SELECTOR));
        if (focusable.length === 0) {
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [goNext, goPrevious, hasMultiple, onClose]);

  function handleTouchStart(e) {
    if (e.touches.length === 1) {
      touchStartX.current = e.touches[0].clientX;
    }
  }

  function handleTouchEnd(e) {
    if (!hasMultiple || touchStartX.current === null || e.changedTouches.length === 0) {
      return;
    }
    const deltaX = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (deltaX <= -40) {
      goNext();
    } else if (deltaX >= 40) {
      goPrevious();
    }
  }

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-[100] flex flex-col bg-black/92 text-white backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex items-center justify-between gap-4 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <h2 id={titleId} className="truncate text-base font-semibold text-white sm:text-lg">
            {productName}
          </h2>
          <div className="flex items-center gap-3 text-xs text-gray-400 sm:text-sm">
            {price !== undefined && price !== null && price !== "" && (
              <span className="font-semibold text-orange-400">{price} FCFA</span>
            )}
            <span>
              Photo {activeIndex + 1} sur {count}
            </span>
          </div>
        </div>

        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          aria-label="Fermer la galerie"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-orange-500"
        >
          <CloseIcon className="h-5 w-5" />
        </button>
      </div>

      <div
        className="relative flex flex-1 items-center justify-center px-4 py-4 sm:px-16 sm:py-6"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {hasMultiple && (
          <button
            type="button"
            onClick={goPrevious}
            aria-label="Photo précédente"
            className="absolute left-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/70 text-white backdrop-blur-sm transition hover:border-orange-400/60 hover:bg-black/90 focus-visible:outline-2 focus-visible:outline-orange-500 sm:left-6"
          >
            <ChevronLeftIcon className="h-5 w-5" />
          </button>
        )}

        <div className="relative h-full max-h-[70vh] w-full max-w-4xl">
          <Image
            src={images[activeIndex]}
            alt={`${productName} — photo ${activeIndex + 1} sur ${count}`}
            fill
            sizes="(min-width: 1024px) 80vw, 95vw"
            className="object-contain"
          />
        </div>

        {hasMultiple && (
          <button
            type="button"
            onClick={goNext}
            aria-label="Photo suivante"
            className="absolute right-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/70 text-white backdrop-blur-sm transition hover:border-orange-400/60 hover:bg-black/90 focus-visible:outline-2 focus-visible:outline-orange-500 sm:right-6"
          >
            <ChevronRightIcon className="h-5 w-5" />
          </button>
        )}
      </div>

      {hasMultiple && (
        <div className="border-t border-white/10 px-4 py-3 sm:px-6">
          <div className="mx-auto flex max-w-2xl items-center justify-center gap-2.5 overflow-x-auto py-1">
            {images.map((src, index) => {
              const isCurrent = index === activeIndex;
              return (
                <button
                  key={`${src}-${index}`}
                  type="button"
                  onClick={() => onSelectIndex(index)}
                  aria-label={`Afficher la photo ${index + 1} sur ${count}`}
                  aria-current={isCurrent ? "true" : undefined}
                  className={`relative h-14 w-20 shrink-0 overflow-hidden rounded-md border-2 transition focus-visible:outline-2 focus-visible:outline-orange-500 sm:h-16 sm:w-24 ${
                    isCurrent
                      ? "border-orange-500 opacity-100 ring-2 ring-orange-500/40"
                      : "border-white/15 opacity-60 hover:opacity-100"
                  }`}
                >
                  <Image src={src} alt="" fill sizes="96px" loading="lazy" className="object-cover" />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}

function ChevronLeftIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

function ChevronRightIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M9 18l6-6-6-6" />
    </svg>
  );
}

function CloseIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

function GalleryIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="3" y="5" width="14" height="14" rx="2" />
      <path d="M7 3h12a2 2 0 0 1 2 2v12" />
    </svg>
  );
}

function ExpandIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
    </svg>
  );
}
