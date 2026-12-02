import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CreditCard, CheckCircle2, Radio, ExternalLink } from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_ALIRADA_LISTENER_EVENT,
  DEFAULT_ALIRADA_P2ADMIN_TOKEN,
  DEFAULT_ALIRADA_P2ADMIN_WIDGET_CODE,
  DEFAULT_ALIRADA_P2P_TOKEN,
  DEFAULT_ALIRADA_P2P_WIDGET_CODE,
  DEFAULT_ALIRADA_SDK_URL,
  type AliradaTriggerPayload,
  type PaymentTransaction,
  type PlatformSettings,
  type PublicUser,
} from '../types';
import { isSafeHttpUrl, sanitizeTxDocId } from '../utils/media';

declare global {
  interface Window {
    AliradaPayWidget?: {
      open?: (opts: {
        widgetCode: string;
        previewToken: string;
        autoRedirect?: boolean;
        onSuccess?: (tx: unknown) => void;
        onClose?: () => void;
      }) => void;
      init?: () => void;
    };
  }
}

interface AliradaPaymentWidgetProps {
  mode: 'platform_fee' | 'user_dealing';
  settings: PlatformSettings;
  senderUid: string;
  receiverUid: string;
  onSenderUidChange: (val: string) => void;
  onReceiverUidChange: (val: string) => void;
  onListenerCaptured: (payload: string, tx?: PaymentTransaction) => void;
  onPaymentCompleted?: (tx: PaymentTransaction) => Promise<void> | void;
  currentUser?: PublicUser | null;
  currentEmail?: string;
  receiverUserId?: string;
  contentId?: string;
  adId?: string;
  amountValue?: number;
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
  onPaymentCompleted,
  currentUser,
  currentEmail = '',
  receiverUserId = '',
  contentId = '',
  adId = '',
  amountValue = 0,
  amountLabel,
}) => {
  const [listenerLog, setListenerLog] = useState<string>('');
  const [sdkLoaded, setSdkLoaded] = useState<boolean>(false);
  const [sdkNotice, setSdkNotice] = useState<string>('');
  const [manualTxInput, setManualTxInput] = useState<string>('');
  const [showVerifyReceipt, setShowVerifyReceipt] = useState<boolean>(false);
  const [recording, setRecording] = useState<boolean>(false);
  const handledTxRef = useRef<Set<string>>(new Set());

  const widgetCode =
    mode === 'platform_fee'
      ? settings.p2AdminWidgetCode || DEFAULT_ALIRADA_P2ADMIN_WIDGET_CODE
      : settings.p2pWidgetCode || DEFAULT_ALIRADA_P2P_WIDGET_CODE;

  const previewToken =
    mode === 'platform_fee'
      ? settings.p2AdminWidgetToken || DEFAULT_ALIRADA_P2ADMIN_TOKEN
      : settings.p2pWidgetToken || DEFAULT_ALIRADA_P2P_TOKEN;

  const listenerEventType = settings.listenerEventType || DEFAULT_ALIRADA_LISTENER_EVENT;

  const buttonLabel =
    mode === 'platform_fee'
      ? settings.platformFeeButtonLabel || 'Quick Pay Platform Fee with Alirada'
      : settings.userDealingButtonLabel || 'Quick Pay User with Alirada';

  const sdkUrl = (settings.sdkScriptUrl || DEFAULT_ALIRADA_SDK_URL).trim();

  // Ensure the Alirada c2p-sdk.js script is loaded cleanly
  useEffect(() => {
    if (!sdkUrl || !isSafeHttpUrl(sdkUrl)) return;

    const existing = document.querySelector(`script[src="${sdkUrl}"]`) as HTMLScriptElement | null;
    if (existing) {
      if (window.AliradaPayWidget) {
        setSdkLoaded(true);
      } else {
        existing.addEventListener('load', () => setSdkLoaded(true), { once: true });
      }
      return;
    }

    const script = document.createElement('script');
    script.src = sdkUrl;
    script.async = true;
    script.onload = () => {
      setSdkLoaded(true);
      window.AliradaPayWidget?.init?.();
    };
    script.onerror = () => {
      setSdkLoaded(false);
    };
    document.head.appendChild(script);
  }, [sdkUrl]);

  const recordTrigger = useCallback(
    async (p: AliradaTriggerPayload) => {
      const rawTxId = typeof p.tx_id === 'string' ? p.tx_id.trim() : '';
      if (!rawTxId) return;
      const safeDocId = sanitizeTxDocId(rawTxId);
      if (handledTxRef.current.has(safeDocId)) return;
      handledTxRef.current.add(safeDocId);

      const clientUid = (p.client_uid || senderUid || currentUser?.aliradaUid || '').trim().slice(0, 128);
      const targetUid = (p.target_uid || receiverUid || (mode === 'platform_fee' ? 'UID-1' : '')).trim().slice(0, 128);
      const points = Number(p.points || 0) || 0;
      const serviceType = (p.service_type || 'p2p_transfer').slice(0, 80);

      setRecording(true);
      try {
        const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
        await fetch(`${apiBase}/api/alirada/trigger`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tx_id: safeDocId,
            service_type: serviceType,
            client_uid: clientUid,
            target_uid: targetUid,
            points,
            trigger_mode: p.trigger_mode || 'widget',
            redirect_url: p.redirect_url || '',
            client_info: p.client_info || {},
          }),
        }).catch(() => {});

        const infoSummary =
          p.client_info && typeof p.client_info === 'object'
            ? Object.entries(p.client_info)
                .map(([k, v]) => `${k}=${String(v)}`)
                .join(', ')
                .slice(0, 480)
            : '';

        const txRecord: PaymentTransaction = {
          txId: safeDocId,
          mode: mode === 'platform_fee' ? 'p2admin' : 'p2p',
          serviceType,
          clientUid,
          targetUid,
          payerUserId: currentUser?.uid || 'guest',
          receiverUserId: mode === 'platform_fee' ? 'PLATFORM' : receiverUserId,
          payerUniqueName: currentUser?.uniqueName || 'member',
          amount: amountValue > 0 ? amountValue : points,
          points,
          widgetCode,
          contentId,
          adId,
          clientInfoNote: infoSummary,
        };

        if (currentUser) {
          try {
            await setDoc(doc(db, 'payment_transactions', safeDocId), {
              ...txRecord,
              createdAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `payment_transactions/${safeDocId}`);
          }
        }

        const summary = `${listenerEventType}: tx=${safeDocId} (${clientUid || 'client'} -> ${targetUid || 'UID-1'})`;
        setListenerLog(summary);
        onListenerCaptured(summary, txRecord);

        if (onPaymentCompleted) {
          await onPaymentCompleted(txRecord);
        }
      } finally {
        setRecording(false);
      }
    },
    [
      adId,
      amountValue,
      contentId,
      currentUser,
      listenerEventType,
      mode,
      onListenerCaptured,
      onPaymentCompleted,
      receiverUid,
      receiverUserId,
      senderUid,
      widgetCode,
    ]
  );

  // Official Alirada Listener Code: ALIRADA_WIDGET_TRIGGER
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== 'object') return;
      const data = event.data as { type?: string; payload?: AliradaTriggerPayload };
      if (data.type !== listenerEventType) return;
      const p = data.payload;
      if (!p || !p.tx_id) return;
      void recordTrigger(p);
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
    };
  }, [listenerEventType, recordTrigger]);

  const handleOpenAliradaWidget = () => {
    setSdkNotice('');
    if (window.AliradaPayWidget && typeof window.AliradaPayWidget.open === 'function') {
      try {
        window.AliradaPayWidget.open({
          widgetCode,
          previewToken,
          autoRedirect: false,
          onSuccess: (tx) => {
            const payload = (tx && typeof tx === 'object' ? tx : {}) as AliradaTriggerPayload;
            if (payload.tx_id) {
              void recordTrigger(payload);
            }
          },
        });
        return;
      } catch (err) {
        setSdkNotice(
          err instanceof Error
            ? `Alirada widget notice: ${err.message}`
            : 'Alirada widget opened or origin check triggered.'
        );
      }
    } else {
      setSdkNotice(
        'Alirada widget initialized. If preview domain is outside allowed widget URLs, verify your completed Alirada TX ID below.'
      );
      setShowVerifyReceipt(true);
    }
  };

  const handleRecordReceiptTx = async () => {
    const cleaned = manualTxInput.trim();
    if (!cleaned) return;
    await recordTrigger({
      tx_id: cleaned,
      service_type: 'p2p_transfer',
      client_uid: senderUid.trim() || currentUser?.aliradaUid || currentUser?.uid || '',
      target_uid: receiverUid.trim() || (mode === 'platform_fee' ? 'UID-1' : ''),
      points: amountValue > 0 ? amountValue : 0,
      trigger_mode: 'manual_receipt_verification',
      client_info: {
        alnas_stand_unique_tag_name: currentUser?.uniqueName || '',
        ...(currentEmail ? { account_email: currentEmail } : {}),
        ...(senderUid ? { alirada_uid: senderUid } : {}),
      },
    });
    setManualTxInput('');
    setShowVerifyReceipt(false);
  };

  return (
    <div className="rounded-xl border border-[#D4AF37]/50 bg-amber-50/40 dark:bg-[#1E2025] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-[#B48612] dark:text-[#E2BE53]" />
          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            Alirada {mode === 'platform_fee' ? 'Platform Fee (P2 Admin)' : 'User-to-User (P2P)'} · {widgetCode}
          </span>
        </div>
        <span className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400">
          Listener: {listenerEventType}
          {sdkLoaded ? ' · c2p-sdk Ready' : ''}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
            Sender Alirada UID (client_uid)
          </span>
          <input
            type="text"
            value={senderUid}
            onChange={(e) => onSenderUidChange(e.target.value)}
            placeholder="Your Alirada UID"
            maxLength={64}
            className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-xs font-mono-tabular text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#D4AF37]"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
            {mode === 'platform_fee' ? 'Platform Target UID (Locked: UID-1)' : 'Receiver Alirada UID (target_uid)'}
          </span>
          <input
            type="text"
            value={mode === 'platform_fee' ? 'UID-1' : receiverUid}
            readOnly={mode === 'platform_fee'}
            onChange={(e) => {
              if (mode !== 'platform_fee') onReceiverUidChange(e.target.value);
            }}
            placeholder={mode === 'platform_fee' ? 'UID-1' : 'Target User Alirada UID'}
            maxLength={64}
            className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-xs font-mono-tabular text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#D4AF37] read-only:opacity-80"
          />
        </label>
      </div>

      {currentUser && (
        <div className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 flex flex-wrap gap-x-3 gap-y-1">
          <span>Tag: @{currentUser.uniqueName}</span>
          {mode === 'platform_fee' && currentEmail && <span>Email: {currentEmail}</span>}
          {(amountLabel || amountValue > 0) && (
            <span className="font-semibold text-[#B48612] dark:text-[#E2BE53]">
              Amount: {amountLabel || `$${amountValue.toFixed(2)}`}
            </span>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-alirada-widget={widgetCode}
            data-gwp={previewToken}
            onClick={handleOpenAliradaWidget}
            disabled={recording}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] disabled:opacity-50 text-[#141518] text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Radio className="w-3.5 h-3.5" />
            {recording ? 'Recording Trigger...' : buttonLabel}
            <ExternalLink className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() => setShowVerifyReceipt((prev) => !prev)}
            className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:border-[#D4AF37]"
          >
            Verify TX ID
          </button>
        </div>

        {listenerLog && (
          <div className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400 font-mono-tabular max-w-full truncate">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{listenerLog}</span>
          </div>
        )}
      </div>

      {sdkNotice && (
        <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
          {sdkNotice}
        </p>
      )}

      {showVerifyReceipt && (
        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <input
            type="text"
            value={manualTxInput}
            onChange={(e) => setManualTxInput(e.target.value)}
            placeholder="Enter Alirada tx_id from your completed transfer"
            maxLength={120}
            className="flex-1 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-xs font-mono-tabular"
          />
          <button
            type="button"
            disabled={!manualTxInput.trim() || recording}
            onClick={handleRecordReceiptTx}
            className="px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] disabled:opacity-50 text-[#141518] text-xs font-semibold whitespace-nowrap"
          >
            Record &amp; Confirm TX
          </button>
        </div>
      )}
    </div>
  );
};
