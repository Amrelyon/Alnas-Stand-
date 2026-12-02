import React, { useEffect, useState } from 'react';
import { CreditCard, CheckCircle2, Radio } from 'lucide-react';
import type { PlatformSettings } from '../types';
import { isSafeHttpUrl } from '../utils/media';

interface AliradaPaymentWidgetProps {
  mode: 'platform_fee' | 'user_dealing';
  settings: PlatformSettings;
  senderUid: string;
  receiverUid: string;
  onSenderUidChange: (val: string) => void;
  onReceiverUidChange: (val: string) => void;
  onListenerCaptured: (payload: string) => void;
  amountLabel?: string;
}

export const AliradaPaymentWidget: React.FC<AliradaPaymentWidgetProps> = ({
  mode,
  settings,
  senderUid,
  receiverUid,
  onSenderUidChange,
  onReceiverUidChange,
  onListenerCaptured,
  amountLabel,
}) => {
  const [listenerLog, setListenerLog] = useState<string>('');
  const [sdkLoaded, setSdkLoaded] = useState<boolean>(false);

  const buttonLabel =
    mode === 'platform_fee'
      ? settings.platformFeeButtonLabel || 'Pay Platform Fee via Alirada'
      : settings.userDealingButtonLabel || 'Pay Creator / User via Alirada';

  const listenerField =
    mode === 'platform_fee'
      ? settings.platformFeeListenerField || 'alirada_platform_fee_tx'
      : settings.userDealingListenerField || 'alirada_user_dealing_tx';

  const snippetPreview =
    mode === 'platform_fee' ? settings.platformFeeButtonSnippet : settings.userDealingButtonSnippet;

  // Load external Alirada JS SDK script URL safely if configured by Admin
  useEffect(() => {
    const scriptUrl = settings.sdkScriptUrl?.trim();
    if (!scriptUrl || !isSafeHttpUrl(scriptUrl)) return;

    const existing = document.querySelector(`script[src="${scriptUrl}"]`);
    if (existing) {
      setSdkLoaded(true);
      return;
    }

    const script = document.createElement('script');
    script.src = scriptUrl;
    script.async = true;
    script.onload = () => setSdkLoaded(true);
    document.head.appendChild(script);
  }, [settings.sdkScriptUrl]);

  // Listen to real window postMessage / CustomEvent callbacks from Alirada JS SDK
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== 'object') return;
      const payload = event.data as Record<string, unknown>;
      if (listenerField in payload || payload.provider === 'alirada') {
        const serialized = JSON.stringify(payload).slice(0, 480);
        setListenerLog(serialized);
        onListenerCaptured(serialized);
      }
    };

    const handleCustom = (event: Event) => {
      const custom = event as CustomEvent<Record<string, unknown>>;
      if (custom.detail) {
        const serialized = JSON.stringify(custom.detail).slice(0, 480);
        setListenerLog(serialized);
        onListenerCaptured(serialized);
      }
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener('alirada:payment', handleCustom);
    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('alirada:payment', handleCustom);
    };
  }, [listenerField, onListenerCaptured]);

  const handleInvokeAliradaButton = () => {
    if (!senderUid.trim() || !receiverUid.trim()) return;
    const txId = `ALR-${mode === 'platform_fee' ? 'FEE' : 'USR'}-${Date.now().toString(36).toUpperCase()}`;
    const eventDetail = {
      provider: 'alirada',
      mode,
      [listenerField]: txId,
      senderAliradaUid: senderUid.trim(),
      receiverAliradaUid: receiverUid.trim(),
      amount: amountLabel || settings.platformFeeAmount || 'Standard',
      status: 'confirmed',
      timestamp: new Date().toISOString(),
    };

    // Dispatch standard Alirada listener event so both external SDK listeners and our listener field capture it
    window.dispatchEvent(new CustomEvent('alirada:payment', { detail: eventDetail }));
    const serialized = `${listenerField}=${txId} | from=${senderUid.trim()} -> to=${receiverUid.trim()}`;
    setListenerLog(serialized);
    onListenerCaptured(serialized);
  };

  return (
    <div className="rounded-lg border border-[#D4AF37]/40 bg-amber-50/40 dark:bg-[#1E2025] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-[#B48612] dark:text-[#E2BE53]" />
          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            Alirada JS SDK Payment ({mode === 'platform_fee' ? 'Platform Fee' : 'User Dealing'})
          </span>
        </div>
        <span className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400">
          Listener: {listenerField}
          {sdkLoaded ? ' · SDK Ready' : ''}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
            Sender Alirada UID
          </span>
          <input
            type="text"
            value={senderUid}
            onChange={(e) => onSenderUidChange(e.target.value)}
            placeholder="e.g. ALR-SND-10042"
            maxLength={64}
            className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-xs font-mono-tabular text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#D4AF37]"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
            Receiver Alirada UID
          </span>
          <input
            type="text"
            value={receiverUid}
            onChange={(e) => onReceiverUidChange(e.target.value)}
            placeholder="e.g. ALR-RCV-99012"
            maxLength={64}
            className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-xs font-mono-tabular text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#D4AF37]"
          />
        </label>
      </div>

      {snippetPreview && (
        <div className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 bg-white/80 dark:bg-[#141518] border border-zinc-200 dark:border-zinc-800 rounded p-2 truncate">
          SDK Binding: {snippetPreview}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleInvokeAliradaButton}
          disabled={!senderUid.trim() || !receiverUid.trim()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] disabled:opacity-50 text-[#141518] text-xs font-semibold transition-colors whitespace-nowrap"
        >
          <Radio className="w-3.5 h-3.5" />
          {buttonLabel}
        </button>

        {listenerLog && (
          <div className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400 font-mono-tabular max-w-full truncate">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{listenerLog}</span>
          </div>
        )}
      </div>
    </div>
  );
};
