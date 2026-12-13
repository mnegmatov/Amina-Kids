import React from 'react';
import { ToastMessage } from '../types';
import { CheckCircle2, Info, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

interface ToastProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const Toast: React.FC<ToastProps> = ({ toasts, onDismiss }) => {
  return (
    <div className="fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] inset-x-3 sm:inset-x-auto sm:right-6 z-50 flex flex-col gap-2 sm:max-w-sm sm:w-full pointer-events-none">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            layout
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 24, scale: 0.96, transition: { duration: 0.15, ease: [0.32, 0.72, 0, 1] } }}
            transition={{ type: 'spring', stiffness: 450, damping: 32 }}
            className="pointer-events-auto flex items-start gap-3 bg-white/95 backdrop-blur-md border border-[#E6DDD0] p-3.5 rounded-[18px] shadow-[0_10px_30px_rgba(74,58,11,0.10)]"
            role="alert"
            aria-live="polite"
          >
            <div className="shrink-0 mt-0.5">
              {toast.type === 'info' ? (
                <div className="w-7 h-7 rounded-full bg-[#F7F1E5] flex items-center justify-center text-[#4A3A0B] border border-[#E6DDD0]">
                  <Info className="w-3.5 h-3.5" />
                </div>
              ) : (
                <div className="w-7 h-7 rounded-full bg-[#F8EBE8] flex items-center justify-center text-[#C88B80]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0 pr-1">
              <h4 className="text-xs font-semibold text-[#4A3A0B] leading-tight">{toast.title}</h4>
              <p className="text-[11px] text-[#7A695D] mt-0.5 leading-relaxed">{toast.message}</p>
            </div>
            <button
              onClick={() => onDismiss(toast.id)}
              className="min-w-[36px] min-h-[36px] -mr-1 -mt-1 flex items-center justify-center text-[#7A695D] hover:text-[#4A3A0B] rounded-full hover:bg-[#FAF6F0] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A69B] shrink-0 cursor-pointer"
              aria-label="Закрыть уведомление"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};
