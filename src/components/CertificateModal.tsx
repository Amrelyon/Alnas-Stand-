import React from 'react';
import { Award, Printer, X } from 'lucide-react';
import type { InteractionRecord } from '../types';

interface CertificateModalProps {
  record: InteractionRecord;
  creatorDisplayName: string;
  onClose: () => void;
}

export const CertificateModal: React.FC<CertificateModalProps> = ({
  record,
  creatorDisplayName,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#1C1E22] border border-[#D4AF37]/50 p-6 sm:p-8 space-y-6 print-only-certificate">
        <div className="flex items-center justify-between no-print">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Printable Achievement Certificate
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] text-[#141518] text-xs font-semibold transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Certificate
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="border-2 border-[#D4AF37] rounded-xl p-6 sm:p-10 text-center space-y-5 bg-zinc-50/60 dark:bg-[#141518]">
          <div className="space-y-1">
            <p className="font-brand text-2xl font-bold gold-brand-text tracking-wide">
              Alnas Stand
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Media Sharing Platform · Official Creator Recognition
            </p>
          </div>

          <div className="mx-auto w-14 h-14 rounded-full border border-[#D4AF37]/60 bg-[#D4AF37]/10 flex items-center justify-center text-[#B48612] dark:text-[#E2BE53]">
            <Award className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h2 className="font-brand text-xl sm:text-2xl font-bold text-zinc-900 dark:text-zinc-100">
              {record.certificateTitle || 'Certificate of Distinguished Response'}
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-300">
              Presented to
            </p>
            <p className="text-2xl font-bold text-zinc-900 dark:text-white">
              {record.responderDisplayName}{' '}
              <span className="text-base font-normal text-[#B48612] dark:text-[#E2BE53]">
                (@{record.responderUniqueName})
              </span>
            </p>
          </div>

          <p className="text-sm text-zinc-600 dark:text-zinc-300 max-w-lg mx-auto leading-relaxed">
            For their {record.kind.replace('_', ' ')} response on{' '}
            <strong className="text-zinc-900 dark:text-zinc-100">{record.contentTitle}</strong>
            {record.evaluationScore ? ` · Evaluation: ${record.evaluationScore}` : ''}
            {record.rewardText ? ` · Reward: ${record.rewardText}` : ''}
            {record.pointsAwarded ? ` · ${record.pointsAwarded} pts` : ''}
            {record.badgeAwarded ? ` · Badge: ${record.badgeAwarded}` : ''}
            {record.cashRewardAwarded ? ` · Cash: ${record.cashRewardAwarded}` : ''}
          </p>

          {record.evaluationText && (
            <blockquote className="text-xs italic text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
              &ldquo;{record.evaluationText}&rdquo;
            </blockquote>
          )}

          <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
            <span>Issued by Creator: {creatorDisplayName}</span>
            <span className="font-mono-tabular">Certificate ID: {record.certificateCode}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
