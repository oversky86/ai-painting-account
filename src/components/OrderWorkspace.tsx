"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  SyntheticEvent as ReactSyntheticEvent,
} from "react";
import {
  ArrowLeft,
  ExternalLink,
  Gift,
  History,
  ImageIcon,
  Maximize2,
  Minus,
  PlayCircle,
  Plus,
  X,
} from "lucide-react";
import { getOrderStageCopy } from "@/lib/order-stage";
import { getInputClasses } from "@/lib/theme";
import type {
  AccountOrder,
  ArtworkVersion,
  CustomerSummary,
  GiftMessage,
  ModificationNote,
  ModificationSelection,
  OrderStage,
} from "@/lib/types";

type ReviewAction = "approve" | "modify";
type MediaAsset = "final" | "reference" | "video";

type OrderWorkspaceProps = {
  orders: AccountOrder[];
  customer: CustomerSummary;
  /** Email-link order that can still be approved. Other guest orders send those actions to Shopify login. */
  guestLinkOrderId?: string;
  onCreate: () => void;
  onReview: (
    order: AccountOrder,
    action: ReviewAction,
    note?: string,
    notes?: ModificationNote[],
  ) => Promise<void>;
  onSaveGift: (
    order: AccountOrder,
    gift: GiftMessage | null,
  ) => Promise<void>;
  onDetailChange?: (open: boolean) => void;
};

const stageLabels: Record<OrderStage, string> = {
  artwork: "Artwork in Progress",
  review: "Ready For Review",
  revision: "Revision In Progress",
  framing: "Preparing Shipment",
  shipping: "Shipped",
  complete: "Shipped",
};

const stageSteps: Record<OrderStage, number> = {
  artwork: 1,
  review: 2,
  revision: 2,
  framing: 3,
  shipping: 4,
  complete: 4,
};

const buttonPrimary =
  "inline-flex min-h-12 items-center justify-center rounded-[8px] bg-[#31271F] px-5 text-[15px] font-semibold text-white transition-colors hover:bg-[#241C16] disabled:cursor-not-allowed disabled:bg-[#BDB9B6]";
const buttonSecondary =
  "ui-outline-control inline-flex min-h-12 items-center justify-center rounded-[8px] border border-[#DCCFBC] bg-white px-5 text-[15px] font-medium text-[#31271F] transition-colors disabled:cursor-not-allowed disabled:text-[#AAA4A0]";

function displayOrderNumber(order: AccountOrder) {
  return order.name.replace(/^#/, "");
}

function stageBadgeClasses(stage: OrderStage) {
  const green = stage === "review" || stage === "shipping" || stage === "complete";
  return `inline-flex min-h-[34px] items-center justify-center whitespace-nowrap rounded-[6px] border px-4 text-[13px] font-semibold ${
    green
      ? "border-[#97CDAA] bg-[#E9F6EE] text-[#2F7D46]"
      : "border-[#E1CCAC] bg-[#FAF4EA] text-[#63523A]"
  }`;
}

function artworkUrl(order: AccountOrder) {
  return order.media.paintingUrl || order.media.photoUrl || "";
}

function replaceOrderSearch(orderId: string | null) {
  const url = new URL(window.location.href);
  if (orderId) url.searchParams.set("order", orderId);
  else url.searchParams.delete("order");
  window.history.replaceState(null, "", `${url.pathname}${url.search}`);
}

export default function OrderWorkspace({
  orders,
  customer,
  guestLinkOrderId = "",
  onCreate,
  onReview,
  onSaveGift,
  onDetailChange,
}: OrderWorkspaceProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("order");
    if (requested && orders.some((order) => order.id === requested)) {
      setSelectedId(requested);
      onDetailChange?.(true);
    }
  }, [onDetailChange, orders]);

  const selectedOrder = orders.find((order) => order.id === selectedId) || null;

  if (selectedOrder) {
    return (
      <OrderDetail
        order={selectedOrder}
        customer={customer}
        onBack={() => {
          setSelectedId(null);
          onDetailChange?.(false);
          replaceOrderSearch(null);
        }}
        onReview={onReview}
        viewOnly={Boolean(guestLinkOrderId) && selectedOrder.id !== guestLinkOrderId}
      />
    );
  }

  if (!orders.length) {
    return (
      <section className="rounded-[8px] border border-[#DCCFBC] bg-white/85 p-8 shadow-[0_18px_38px_rgba(43,31,21,0.05)]">
        <h2 className="text-[26px] font-semibold text-[#241C16]">No orders yet</h2>
        <p className="mt-3 max-w-xl text-sm leading-7 text-[#5F564B]">
          Start your first ViewBrush portrait and track every studio step here.
        </p>
        <button type="button" onClick={onCreate} className={`${buttonPrimary} mt-7`}>
          Start Your Painting
        </button>
      </section>
    );
  }

  return (
    <section aria-labelledby="orders-heading">
      <h2 id="orders-heading" className="sr-only">All Orders</h2>
      <p className="mb-4 text-[13px] leading-5 text-[#6C6054] lg:text-sm lg:leading-7">
        {orders.length} {orders.length === 1 ? "order is" : "orders are"} saved to this workspace. The newest order appears first.
      </p>
      <div className="grid gap-4">
        {orders.map((order) => (
          <OrderListCard
            key={order.id}
            order={order}
            senderName={`${customer.firstName} ${customer.lastName}`.trim()}
            onOpen={() => {
              setSelectedId(order.id);
              onDetailChange?.(true);
              replaceOrderSearch(order.id);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            onSaveGift={onSaveGift}
          />
        ))}
      </div>
    </section>
  );
}

function OrderListCard({
  order,
  senderName,
  onOpen,
  onSaveGift,
}: {
  order: AccountOrder;
  senderName: string;
  onOpen: () => void;
  onSaveGift: OrderWorkspaceProps["onSaveGift"];
}) {
  const [giftOpen, setGiftOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [giftError, setGiftError] = useState("");
  const image = artworkUrl(order);
  const hasGiftMessage = Boolean(order.giftMessage);
  const primaryLabel = order.businessStatus === "customer_action_required"
    ? "Update Request"
    : order.orderStage === "review"
      ? "Review Portrait"
      : "View Order";
  const statusText = order.businessStatus === "customer_action_required"
    ? "Update Requested"
    : stageLabels[order.orderStage];

  const openGiftMessage = () => {
    setGiftError("");
    setGiftOpen(true);
  };

  const handleGiftToggle = async (enabled: boolean) => {
    setGiftError("");
    if (enabled) {
      setGiftOpen(true);
      return;
    }
    if (!hasGiftMessage || busy) return;
    setBusy(true);
    try {
      await onSaveGift(order, null);
    } catch {
      setGiftError("We couldn't remove the gift message. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <article className="rounded-[8px] border border-[#DCCFBC] bg-white/85 p-4 shadow-[0_18px_38px_rgba(43,31,21,0.05)] lg:grid lg:min-h-[196px] lg:grid-cols-[148px_minmax(0,1fr)_260px] lg:items-center lg:gap-5 lg:p-6">
        <div className="grid grid-cols-[116px_minmax(0,1fr)] gap-6 lg:block">
          <div className="h-[116px] w-[116px] overflow-hidden rounded-[6px] border border-[#DCCFBC] bg-[#F3EBDE] lg:h-[148px] lg:w-[148px] lg:rounded-[8px]">
            {image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={image} alt={`${order.media.conceptTitle || "Custom"} portrait`} width={148} height={148} className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full items-center justify-center text-[#8F816C]"><ImageIcon aria-hidden="true" /></span>
            )}
          </div>
          <div className="min-w-0 lg:hidden">
            <h3 className="text-lg font-bold leading-6 text-[#241C16]">{order.media.conceptTitle || "Custom Portrait"}</h3>
            <p className="mt-1 break-all text-xs leading-[17px] text-[#241C16]">Order # {displayOrderNumber(order)}</p>
            <div className="mt-2 flex gap-4 text-xs font-semibold"><span>{order.deliveryLabel}</span><span>{order.total}</span></div>
            <span className={`${stageBadgeClasses(order.orderStage)} mt-3 w-full px-2 text-[11.5px]`}>{statusText}</span>
          </div>
        </div>

        <div className="hidden min-w-0 lg:block">
          <h3 className="text-2xl font-bold leading-8 text-[#211C19]">{order.media.conceptTitle || "Custom Portrait"}</h3>
          <p className="mt-1 text-[13px] leading-[18px] text-[#231D1A]">Order # {displayOrderNumber(order)}</p>
          <div className="mt-4 flex gap-7 text-xs">
            <p><span className="font-semibold text-[#806E5A]">Delivery</span> <strong className="ml-1 text-sm text-[#211C19]">{order.deliveryLabel}</strong></p>
            <p><span className="font-semibold text-[#806E5A]">Total</span> <strong className="ml-1 text-[15px] text-[#211C19]">{order.total}</strong></p>
          </div>
          <span className={`${stageBadgeClasses(order.orderStage)} mt-4`}>{statusText}</span>
        </div>

        <div className="mt-5 grid gap-3 border-t border-[#E5DCCF] pt-5 lg:mt-0 lg:border-0 lg:p-0">
          <button type="button" onClick={onOpen} className={buttonPrimary}>{primaryLabel}</button>
          <div
            className={`grid min-h-[52px] grid-cols-[52px_minmax(0,1fr)_52px] items-center rounded-[8px] border bg-white transition-colors ${hasGiftMessage ? "border-[#B6A48C] bg-[#FCF8F3]" : "border-[#DCCFBC]"}`}
            aria-busy={busy}
          >
            <label className="relative flex min-h-11 min-w-11 items-center justify-center rounded-[7px]" aria-label={hasGiftMessage ? "Remove gift message" : "Include gift message"}>
              <input
                type="checkbox"
                role="switch"
                checked={hasGiftMessage}
                disabled={!order.canEditGift || busy}
                onChange={(event) => { void handleGiftToggle(event.currentTarget.checked); }}
                className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
              />
              <span className="pointer-events-none relative block h-6 w-10 rounded-full bg-[#C9BDAA] transition-colors peer-checked:bg-[#A58964] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#31271F] peer-disabled:opacity-50" aria-hidden="true">
                <span className={`pointer-events-none absolute top-[3px] block h-[18px] w-[18px] rounded-full bg-[#FFFDFB] shadow-[0_1px_4px_rgba(49,39,31,0.24)] transition-transform ${hasGiftMessage ? "translate-x-[19px]" : "translate-x-[3px]"}`} />
              </span>
            </label>
            <span className="flex min-w-0 items-center justify-center gap-2 px-2 text-[#2D241B]">
              <Gift size={16} className="shrink-0 text-[#6E6254]" aria-hidden="true" />
              <strong className="truncate text-sm font-semibold">Gift Message</strong>
            </span>
            {hasGiftMessage ? (
              <button
                type="button"
                onClick={openGiftMessage}
                disabled={busy}
                className="gift-message-action min-h-11 px-1 text-[#6B563C] underline decoration-1 underline-offset-4 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {order.canEditGift ? "Edit" : "View"}
              </button>
            ) : <span aria-hidden="true" />}
          </div>
          {giftError && !giftOpen ? <p className="text-xs leading-5 text-[#A33A32]" role="alert">{giftError}</p> : null}
        </div>
      </article>

      {giftOpen ? (
        <GiftMessageDialog
          initialMessage={order.giftMessage}
          senderName={senderName}
          busy={busy}
          error={giftError}
          readOnly={!order.canEditGift}
          onClose={() => setGiftOpen(false)}
          onSave={async (message) => {
            setGiftError("");
            setBusy(true);
            try {
              await onSaveGift(order, message);
              setGiftOpen(false);
            } catch {
              setGiftError("We couldn't save the gift message. Please try again.");
            } finally {
              setBusy(false);
            }
          }}
        />
      ) : null}
    </>
  );
}

function OrderDetail({
  order,
  customer,
  onBack,
  onReview,
  viewOnly = false,
}: {
  order: AccountOrder;
  customer: CustomerSummary;
  onBack: () => void;
  onReview: OrderWorkspaceProps["onReview"];
  viewOnly?: boolean;
}) {
  const [mode, setMode] = useState<"detail" | "modify" | "reconsider">("detail");
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const image = artworkUrl(order);
  const needsCustomerAction = order.businessStatus === "customer_action_required";

  useEffect(() => {
    if (mode === "modify") window.scrollTo({ top: 0, behavior: "smooth" });
  }, [mode]);

  if (mode === "modify") {
    return (
      <ModificationComposer
        image={image}
        initialNotes={
          needsCustomerAction && order.customerAction?.type === "clarification_required"
            ? order.modificationNotes
            : []
        }
        busy={busy}
        error={error}
        onCancel={() => setMode("detail")}
        onSubmit={async (notes) => {
          setBusy(true);
          setError("");
          try {
            await onReview(order, "modify", JSON.stringify({ notes }), notes);
            setMode("detail");
            window.scrollTo({ top: 0, behavior: "smooth" });
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Unable to submit modification request.");
          } finally {
            setBusy(false);
          }
        }}
      />
    );
  }

  return (
    <section aria-labelledby="order-detail-title" className="pb-10">
      <button type="button" onClick={onBack} className="relative -top-4 inline-flex min-h-11 items-center gap-1 text-[13px] text-[#66594E] hover:text-[#241C16] lg:top-0">
        <ArrowLeft size={15} aria-hidden="true" /> Back to all orders
      </button>
      <div className="-mt-3 flex flex-wrap items-center justify-between gap-3 lg:mt-0">
        <div className="flex min-w-0 items-center gap-3 lg:gap-6">
          <div className="min-w-0">
          <h2 id="order-detail-title" className="truncate whitespace-nowrap text-[24px] font-semibold leading-8 text-[#2B211C] lg:text-[34px] lg:leading-[49px]">
            Order # {displayOrderNumber(order)}
          </h2>
          </div>
          <span className={`${stageBadgeClasses(order.orderStage)} shrink-0`}>
            {needsCustomerAction ? "Update Requested" : stageLabels[order.orderStage]}
          </span>
        </div>
        {order.versionCount > 0 ? (
          <button type="button" onClick={() => setHistoryOpen(true)} className={`${buttonSecondary} w-full gap-2 sm:w-auto`}>
            <History size={18} aria-hidden="true" />
            Version History
          </button>
        ) : null}
      </div>

      <OrderProgress stage={order.orderStage} />

      <div className="mt-4 grid gap-4">
        {order.orderStage === "artwork" ? <ArtworkProgressPanel order={order} /> : null}
        {order.orderStage === "review" || mode === "reconsider" ? (
          <ReviewPanel
            order={order}
            studioFeedback={mode === "reconsider" ? order.customerAction?.message : undefined}
            onApprove={() => {
              if (viewOnly) {
                redirectToShopifyLogin();
                return;
              }
              setApprovalOpen(true);
            }}
            onModify={() => {
              if (viewOnly) {
                redirectToShopifyLogin();
                return;
              }
              setMode("modify");
            }}
          />
        ) : null}
        {order.orderStage === "revision" && mode !== "reconsider" ? (
          <RevisionPanel
            order={order}
            onResubmit={needsCustomerAction ? () => {
                if (viewOnly) {
                  redirectToShopifyLogin();
                  return;
                }
                setMode("reconsider");
              } : undefined}
          />
        ) : null}
        {order.orderStage === "framing" ? (
          <ApprovedPanel order={order} />
        ) : null}
        {order.orderStage === "shipping" || order.orderStage === "complete" ? (
          <ShippedPanel order={order} />
        ) : null}
        <OrderSummary order={order} customer={customer} />
      </div>

      {approvalOpen ? (
        <ApprovalDialog
          image={image}
          busy={busy}
          error={error}
          onClose={() => setApprovalOpen(false)}
          onConfirm={async () => {
            setBusy(true);
            setError("");
            try {
              await onReview(order, "approve");
              setApprovalOpen(false);
            } catch (cause) {
              setError(cause instanceof Error ? cause.message : "Unable to approve portrait.");
            } finally {
              setBusy(false);
            }
          }}
        />
      ) : null}
      {historyOpen ? <VersionHistoryDialog order={order} onClose={() => setHistoryOpen(false)} /> : null}
    </section>
  );
}

function OrderProgress({ stage }: { stage: OrderStage }) {
  const current = stageSteps[stage];
  const steps = ["Order placed", "Portrait Review", "Preparing Shipment", "Shipped"];
  return (
    <div className="mt-5 rounded-[8px] border border-[#D8CAB9] bg-white px-4 py-5 shadow-[0_8px_24px_rgba(0,0,0,0.05)] lg:px-6">
      <div className="grid grid-cols-4 gap-2 lg:max-w-[730px]">
        {steps.map((label, index) => {
          const active = index + 1 <= current;
          return (
            <div key={label}>
              <div className={`h-1 rounded-full ${active ? "bg-[#35261E]" : "bg-[#E5DCCF]"}`} />
              <p className={`mt-2 text-[11px] font-semibold leading-4 lg:text-xs ${active ? "text-[#35261E]" : "text-[#938575]"}`}>
                <span className="lg:hidden">{["Placed", "Review", "Prepare", "Shipped"][index]}</span>
                <span className="hidden lg:inline">{label}</span>
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ArtworkProgressPanel({ order }: { order: AccountOrder }) {
  const image = artworkUrl(order);
  return (
    <article className="rounded-[8px] border border-[#DAC9B2] bg-white p-4 lg:flex lg:min-h-[204px] lg:items-start lg:gap-4 lg:p-6">
      <div className="h-[88px] w-[88px] shrink-0 overflow-hidden rounded-[6px] bg-[#F3EBDE]">
        {image ? <PreviewImage src={image} alt="Portrait being created" className="h-full w-full object-cover" /> : null}
      </div>
      <div className="mt-4 lg:mt-0">
        <span className={stageBadgeClasses("artwork")}>Artwork in Progress</span>
        <p className="mt-4 text-sm leading-6 text-[#6C6054]">{getOrderStageCopy("artwork").currentDescription}</p>
      </div>
    </article>
  );
}

function redirectToShopifyLogin() {
  const current = new URL(window.location.href);
  current.searchParams.delete("token");
  const returnTo = `${current.pathname}${current.search}`;
  const params = new URLSearchParams({
    return_to: returnTo,
    shop: current.searchParams.get("shop") || "prod",
  });
  window.location.assign(`/api/auth/login?${params.toString()}`);
}

function ReviewPanel({ order, studioFeedback, onApprove, onModify }: { order: AccountOrder; studioFeedback?: string; onApprove: () => void; onModify: () => void }) {
  const [asset, setAsset] = useState<"final" | "reference" | "video">("final");
  const [fullScreen, setFullScreen] = useState(false);
  const image = asset === "reference"
    ? order.media.aiPreviewUrl || artworkUrl(order)
    : asset === "video"
      ? order.media.videoPosterUrl || artworkUrl(order)
      : artworkUrl(order);
  const isVideo = asset === "video" && Boolean(order.media.videoUrl);

  return (
    <article className="rounded-[8px] border border-[#DAC9B2] bg-white p-4 lg:p-6">
      <h3 className="text-[22px] font-bold leading-7 text-[#231D1A] lg:text-xl">Review your portrait</h3>
      <p className="mt-2 text-sm leading-[22px] text-[#6C6054]">The artwork is ready. Review the preview, then approve it for shipment or request a modification.</p>
      {studioFeedback ? (
        <aside className="mt-4 rounded-[7px] border border-[#D7B983] bg-[#FFFBF3] p-4" aria-label="Studio feedback">
          <p className="text-xs font-bold uppercase text-[#8A642A]">Studio feedback on your previous request</p>
          <p className="mt-2 whitespace-pre-line text-sm leading-6 text-[#65584B]">{studioFeedback}</p>
        </aside>
      ) : null}
      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,772px)_340px] lg:gap-10">
        <div>
          <PreviewSurface image={image} video={isVideo ? order.media.videoUrl : undefined} onExpand={() => setFullScreen(true)} />
        </div>
        <aside className="lg:flex lg:min-h-0 lg:flex-col">
          <MediaTabs order={order} selected={asset} onSelect={setAsset} />
          <div className="mt-6 border-t border-[#E7DCCC] pt-6 lg:flex lg:flex-1 lg:flex-col">
            <div className="mt-7 grid gap-3 lg:mt-auto">
              <button type="button" onClick={onApprove} className={buttonPrimary}>Approve Portrait</button>
              {order.canModify ? (
                <button type="button" onClick={onModify} className={buttonSecondary}>Ask for Modification</button>
              ) : (
                <p className="text-sm leading-[22px] text-[#6C6054]">
                  Modification requests are no longer available for this portrait. Please approve to continue.
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>
      {fullScreen && image ? <FullScreenPreview image={image} video={isVideo ? order.media.videoUrl : undefined} onClose={() => setFullScreen(false)} /> : null}
    </article>
  );
}

function ApprovedPanel({ order }: { order: AccountOrder }) {
  const [asset, setAsset] = useState<MediaAsset>("final");
  const [fullScreen, setFullScreen] = useState(false);
  const image = selectedMediaImage(order, asset);
  const isVideo = asset === "video" && Boolean(order.media.videoUrl);

  return (
    <>
      <article className="rounded-[8px] border border-[#DAC9B2] bg-white p-4 lg:p-6">
        <h3 className="text-xl font-bold">Preparing Shipment</h3>
        <p className="mt-3 text-sm leading-6 text-[#6C6054]">The portrait is approved. The studio is confirming packing and dispatch details.</p>
      </article>
      <article className="rounded-[8px] border border-[#DAC9B2] bg-white p-4 lg:p-6">
        <div><h3 className="text-[22px] font-bold">Your Portrait is Approved.</h3><p className="mt-2 text-sm text-[#6C6054]">Artwork changes are no longer available at this stage.</p></div>
        <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,772px)_340px] lg:gap-10">
          <PreviewSurface image={image} video={isVideo ? order.media.videoUrl : undefined} onExpand={() => setFullScreen(true)} />
          <aside className="flex flex-col">
            <MediaTabs order={order} selected={asset} onSelect={setAsset} />
            <div className="mt-6 flex flex-1 flex-col border-t border-[#E7DCCC] pt-6">
              <div className="mt-auto grid gap-3">
                <button type="button" disabled className="inline-flex min-h-12 w-full items-center justify-center rounded-[8px] bg-[#AFA8A2] px-5 text-[15px] font-semibold text-white">Approved</button>
              </div>
            </div>
          </aside>
        </div>
      </article>
      {fullScreen && image ? <FullScreenPreview image={image} video={isVideo ? order.media.videoUrl : undefined} onClose={() => setFullScreen(false)} /> : null}
    </>
  );
}

function RevisionPanel({ order, onResubmit }: { order: AccountOrder; onResubmit?: () => void }) {
  const notes = order.modificationNotes;
  const action = order.customerAction;
  const clarification = action?.type === "clarification_required";
  return (
    <article className="rounded-[8px] border border-[#DAC9B2] bg-white p-4 lg:p-6">
      <h3 className="text-xl font-bold">Submitted modification request</h3>
      <p className="mt-3 max-w-3xl text-sm leading-[22px] text-[#6C6054]">
        {action
          ? "The studio reviewed your notes and needs an updated request before work can continue."
          : "The artist is revising the portrait based on your notes. You will receive an email when the updated artwork is ready to review."}
      </p>
      {action && onResubmit ? (
        <section className="mt-5 rounded-[7px] border border-[#D7B983] bg-[#FFFBF3] p-4 lg:flex lg:items-center lg:justify-between lg:gap-8 lg:p-5" aria-labelledby="customer-action-title">
          <div>
            <p className="text-xs font-bold uppercase text-[#8A642A]">Studio feedback</p>
            <h4 id="customer-action-title" className="mt-2 text-lg font-bold text-[#2B211C]">
              {clarification ? "More detail is needed" : "This modification cannot be completed"}
            </h4>
            <p className="mt-2 max-w-3xl whitespace-pre-line text-sm leading-6 text-[#65584B]">
              {action.message || "The studio needs updated instructions before work can continue."}
            </p>
          </div>
          <button type="button" onClick={onResubmit} className={`${buttonPrimary} mt-4 w-full shrink-0 lg:mt-0 lg:w-auto`}>
            Review Portrait Again
          </button>
        </section>
      ) : null}
      <div className="mt-5 grid gap-6 border-t border-[#E7DCCC] pt-5 lg:grid-cols-[minmax(0,772px)_minmax(0,1fr)] lg:gap-10">
        <AnnotatedImage src={artworkUrl(order)} notes={notes} fit="review" />
        <div><h4 className="text-base font-bold">Modification Request</h4><ol className="mt-5 grid gap-3 text-sm text-[#6C6054]">{notes.map((note, index) => <li key={note.id}>#{index + 1} {note.text}</li>)}</ol></div>
      </div>
    </article>
  );
}

function ShippedPanel({ order }: { order: AccountOrder }) {
  const tracking = order.tracking;
  const company = tracking?.company || "Not available";
  const trackingNumber = tracking?.number || "Not available";
  const trackingUrl = tracking?.number ? tracking.url : "";
  return (
    <>
      <article className="h-[110px] overflow-hidden rounded-[8px] border border-[#DAC9B2] bg-white p-4 lg:h-auto lg:p-6"><h3 className="text-lg font-bold lg:text-xl">Your portrait has shipped.</h3><p className="mt-2 text-[13px] leading-5 text-[#6C6054] lg:mt-3 lg:text-sm lg:leading-6">This approved portrait has shipped. Changes are no longer available for this order.</p></article>
      <article className="rounded-[8px] border border-[#DAC9B2] bg-white p-4 lg:min-h-[220px] lg:p-6">
        <h3 className="text-lg font-bold lg:text-xl">Tracking details</h3>
        <p className="mt-2 max-w-xl text-[13px] leading-5 text-[#6C6054] lg:mt-3 lg:text-sm lg:leading-6">Use the tracking number below to view the latest shipment details from the carrier.</p>
        <dl className="mt-5 grid gap-5 border-t border-[#E7DCCC] pt-5 text-sm sm:grid-cols-2 lg:max-w-[680px] lg:gap-10">
          <div>
            <dt className="text-xs font-medium text-[#6C6054]">Carrier</dt>
            <dd className="mt-2 font-semibold text-[#241C16]">{company}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[#6C6054]">Tracking Number</dt>
            <dd className="mt-2 min-w-0">
              {trackingUrl ? (
                <a
                  href={trackingUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 max-w-full items-center gap-2 break-all font-semibold text-[#5E4936] underline decoration-1 underline-offset-4 hover:text-[#31271F]"
                  aria-label={`Track shipment ${trackingNumber} with ${company}`}
                >
                  <span>{trackingNumber}</span>
                  <ExternalLink size={14} className="shrink-0" aria-hidden="true" />
                </a>
              ) : <span className="font-semibold text-[#241C16]">{trackingNumber}</span>}
            </dd>
          </div>
        </dl>
      </article>
    </>
  );
}

function selectedMediaImage(order: AccountOrder, asset: MediaAsset) {
  if (asset === "reference") return order.media.aiPreviewUrl || artworkUrl(order);
  if (asset === "video") return order.media.videoPosterUrl || artworkUrl(order);
  return artworkUrl(order);
}

function MediaTabs({ order, selected, onSelect }: { order: AccountOrder; selected: MediaAsset; onSelect: (value: MediaAsset) => void }) {
  const rows = [
    { id: "final" as const, label: "Final Portrait", image: artworkUrl(order) },
    { id: "reference" as const, label: "AI Reference", image: order.media.aiPreviewUrl || artworkUrl(order) },
    { id: "video" as const, label: "Studio Video", image: order.media.videoPosterUrl || artworkUrl(order), video: true },
  ];
  return <div className="grid grid-cols-3 gap-2">{rows.map((row) => <button key={row.id} type="button" onClick={() => onSelect(row.id)} className={`media-tab flex aspect-[5/6] min-w-0 flex-col overflow-hidden rounded-[6px] border bg-[#FCF8F4] text-left transition-colors hover:bg-[#FBF8F3] ${selected === row.id ? "border-[#31271F]" : "border-[#DCCFBC]"}`}><span className="relative block min-h-0 flex-1 overflow-hidden">{row.image ? <PreviewImage src={row.image} alt={`${row.label} thumbnail`} className="h-full w-full object-cover transition-transform duration-200 ease-out" /> : null}{row.video ? <PlayCircle size={24} className="absolute right-2 top-2 rounded bg-[#35261E] p-0.5 text-white" /> : null}</span><span className="flex min-h-10 items-center truncate px-2 py-2 text-[13px] font-medium">{row.label}</span></button>)}</div>;
}

function PreviewSurface({ image, video, onExpand }: { image: string; video?: string; onExpand?: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [isZooming, setIsZooming] = useState(false);

  const updateZoomPoint = (event: ReactPointerEvent<HTMLDivElement>) => {
    const supportsDesktopHover = window.matchMedia("(min-width: 1024px) and (hover: hover) and (pointer: fine)").matches;
    if (video || event.pointerType !== "mouse" || !supportsDesktopHover || !imageRef.current) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = Math.min(100, Math.max(0, ((event.clientX - bounds.left) / bounds.width) * 100));
    const y = Math.min(100, Math.max(0, ((event.clientY - bounds.top) / bounds.height) * 100));
    imageRef.current.style.transformOrigin = `${x}% ${y}%`;
  };

  return (
    <div
      className={`relative flex aspect-square min-h-[326px] items-center justify-center overflow-hidden rounded-[8px] bg-[#EFE8DD] p-4 lg:aspect-auto lg:h-[506px] lg:p-5 ${video ? "" : "lg:cursor-crosshair"}`}
      onPointerEnter={(event) => {
        const supportsDesktopHover = window.matchMedia("(min-width: 1024px) and (hover: hover) and (pointer: fine)").matches;
        if (!video && event.pointerType === "mouse" && supportsDesktopHover) setIsZooming(true);
      }}
      onPointerLeave={() => setIsZooming(false)}
      onPointerMove={updateZoomPoint}
    >
      {video ? (
        <video ref={videoRef} src={video} poster={image} controls preload="metadata" playsInline className="h-full w-full object-contain" />
      ) : image ? (
        // Shopify media URLs are dynamic and cannot be enumerated in next.config.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imageRef}
          src={image}
          alt="Finished custom portrait"
          width={799}
          height={1200}
          loading="eager"
          decoding="async"
          draggable="false"
          className="h-full w-full object-contain transition-transform duration-150 ease-out"
          style={{ transform: isZooming ? "scale(2)" : "scale(1)" }}
        />
      ) : (
        <ImageIcon size={36} className="text-[#8F816C]" />
      )}
      {onExpand && image ? (
        <button
          type="button"
          onClick={() => {videoRef.current?.pause();onExpand();}}
          aria-label={video ? "Open full-screen studio video" : "Open full-screen portrait"}
          className="absolute left-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-[6px] bg-[#35261E]/65 text-white before:absolute before:-inset-1 before:content-[''] hover:bg-[#35261E]/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#35261E]"
        >
          <Maximize2 size={20} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

function OrderSummary({ order, customer }: { order: AccountOrder; customer: CustomerSummary }) {
  const address = order.shippingAddress || customer.defaultAddress;
  const rows = [
    ["Order #", displayOrderNumber(order)],
    ["Artwork", order.media.style || order.media.conceptTitle || "—"],
    ["Size", order.media.size || "—"],
    ["Presentation", order.media.finishLabel || order.media.frameLabel || "—"],
    ["Number of Pets", "2"],
    ["Gift message", order.giftMessage ? "Added" : "Not added"],
    ["Delivery", order.deliveryLabel],
    ["Total", order.total],
  ];
  return <article className="min-h-[568px] rounded-[8px] border border-[#DAC9B2] bg-white p-4 lg:grid lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_340px] lg:p-6"><div><h3 className="text-lg font-bold">Order summary</h3><dl className="mt-5 grid gap-3 text-sm lg:grid-cols-4 lg:gap-x-8 lg:gap-y-6">{rows.map(([label,value]) => <div key={label} className="flex justify-between gap-5 lg:block"><dt className="text-[13px] text-[#6C6054]">{label}</dt><dd className={`text-right lg:mt-2 lg:text-left ${label === "Total" ? "font-bold" : "font-medium"}`}>{value}</dd></div>)}</dl></div><div className="mt-6 border-t border-[#E5DCCF] pt-6 lg:mt-0 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0"><h3 className="text-lg font-bold">Shipping information</h3>{address ? <dl className="mt-5 grid gap-2 text-sm"><SummaryRow label="Name" value={address.fullName} /><SummaryRow label="Phone" value="+1 (415) 555-0138" /><SummaryRow label="Address" value={`${address.street}\n${address.city}${address.region ? `, ${address.region}` : ""} ${address.postalCode}`} /><SummaryRow label="Country" value={address.country} /></dl> : <p className="mt-4 text-sm text-[#6C6054]">No shipping address available.</p>}</div></article>;
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return <div className="grid grid-cols-[88px_minmax(0,1fr)] gap-4"><dt className="text-[#6C6054]">{label}</dt><dd className="whitespace-pre-line text-right font-medium lg:text-left">{value}</dd></div>;
}

function ModificationComposer({ image, initialNotes, busy, error, onCancel, onSubmit }: { image: string; initialNotes: ModificationNote[]; busy: boolean; error: string; onCancel: () => void; onSubmit: (notes: ModificationNote[]) => Promise<void> }) {
  const [notes, setNotes] = useState<ModificationNote[]>(initialNotes);
  const [draft, setDraft] = useState<ModificationSelection | null>(null);
  const [pendingSelection, setPendingSelection] = useState<ModificationSelection | null>(null);
  const [pendingText, setPendingText] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [imageAspectRatio, setImageAspectRatio] = useState(799 / 1200);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const draftRef = useRef<ModificationSelection | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const imageIsWideForDesktopCanvas = imageAspectRatio > 608 / 626;

  const handleImageLoad = (event: ReactSyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth, naturalHeight } = event.currentTarget;
    if (naturalWidth > 0 && naturalHeight > 0) {
      setImageAspectRatio(naturalWidth / naturalHeight);
    }
  };

  useEffect(() => {
    if (pendingSelection) return;
    canvasRef.current?.focus();
  }, [pendingSelection]);

  const point = (event: ReactPointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / bounds.width) * 100;
    const y = ((event.clientY - bounds.top) / bounds.height) * 100;
    return {
      x: Math.min(100, Math.max(0, x)),
      y: Math.min(100, Math.max(0, y)),
    };
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pendingSelection || event.button !== 0) return;
    event.preventDefault();
    const next = point(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    startRef.current = next;
    const selection = { x: next.x, y: next.y, width: 0, height: 0 };
    draftRef.current = selection;
    setDraft(selection);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = startRef.current;
    if (!start) return;
    const next = point(event);
    const selection = { x: Math.min(start.x, next.x), y: Math.min(start.y, next.y), width: Math.abs(next.x - start.x), height: Math.abs(next.y - start.y) };
    draftRef.current = selection;
    setDraft(selection);
  };
  const onPointerUp = () => {
    const selection = draftRef.current;
    const start = startRef.current;
    if (selection && start) {
      const nextSelection = selection.width >= 3 && selection.height >= 3
        ? selection
        : { x: start.x, y: start.y, width: 0, height: 0 };
      setPendingSelection(nextSelection);
      setPendingText("");
    }
    startRef.current = null;
    draftRef.current = null;
    setDraft(null);
  };
  const onPointerCancel = () => {
    startRef.current = null;
    draftRef.current = null;
    setDraft(null);
  };
  const onCanvasKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (pendingSelection) return;
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    setPendingSelection({ x: 50, y: 50, width: 0, height: 0 });
    setPendingText("");
  };
  const cancelPending = () => {
    setPendingSelection(null);
    setPendingText("");
  };
  const sendPending = () => {
    const text = pendingText.trim();
    if (!pendingSelection || !text) return;
    setNotes((current) => [
      ...current,
      { id: crypto.randomUUID(), text, selection: pendingSelection },
    ]);
    setPendingSelection(null);
    setPendingText("");
  };
  const complete = notes.length > 0 && notes.every((note) => note.text.trim());
  const activeSelection = draft || pendingSelection;
  const overlayNotes = activeSelection
    ? [...notes, { id: "draft", text: "", selection: activeSelection }]
    : notes;
  const pendingNumber = notes.length + 1;
  const composerStyle: CSSProperties | undefined = pendingSelection
    ? {
        left: pendingSelection.x + pendingSelection.width <= 42
          ? `clamp(0px, calc(${pendingSelection.x + pendingSelection.width}% + 16px), calc(100% - 292px))`
          : `clamp(0px, calc(${pendingSelection.x}% - 308px), calc(100% - 292px))`,
        top: `clamp(0px, ${pendingSelection.y}%, calc(100% - 180px))`,
      }
    : undefined;

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 lg:p-6">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="modification-workspace-title"
        className="h-full w-full overflow-y-auto bg-white p-[15px] lg:relative lg:h-[min(868px,calc(100dvh-48px))] lg:max-w-[1110px] lg:rounded-[8px] lg:border lg:border-[#DCCFBC] lg:bg-[#FBF8F3] lg:p-0 lg:shadow-[0_30px_80px_rgba(20,14,10,0.35)]"
      >
        <header className="relative lg:h-[71px] lg:border-b lg:border-[#DCCFBC]">
          <h2
            id="modification-workspace-title"
            className="text-[24px] font-bold leading-[30px] text-[#231D1A] lg:absolute lg:left-[18px] lg:top-[24px] lg:text-[22px] lg:font-semibold lg:leading-[26px] lg:text-[#241C16]"
          >
            Tell the artist what to adjust.
          </h2>
          <button
            type="button"
            onClick={onCancel}
            className="hidden h-11 w-11 items-center justify-center text-[#241C16] lg:absolute lg:right-[22px] lg:top-[13px] lg:flex"
            aria-label="Close modification workspace"
          >
            <X size={24} aria-hidden="true" />
          </button>
        </header>

        <p className="mt-3 text-[14px] leading-[20px] text-[#6F6055] lg:hidden">
          Tap a point or drag to select an area, then add your modification note.
        </p>

        <div className="hidden h-[56px] items-center rounded-[8px] border border-[#D8C8B6] bg-[#FBF8F3] px-4 text-[14px] leading-[22px] text-[#4F443A] lg:mx-[31px] lg:mt-[25px] lg:flex">
          Click a point or drag to select an area, then add your modification note.
        </div>

        <div className="mt-5 grid gap-6 lg:mx-[30px] lg:mt-[23px] lg:grid-cols-[640px_374px] lg:gap-[33px]">
          <div className="relative flex w-full items-center justify-center overflow-hidden rounded-[8px] bg-[#EFE8DD] p-4 lg:h-[658px] lg:w-[640px]">
            <div
              ref={canvasRef}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
              onKeyDown={onCanvasKeyDown}
              role="application"
              tabIndex={0}
              aria-label="Click a point or draw a rectangular modification area on the portrait"
              className={`relative w-full touch-none overflow-hidden rounded-[8px] select-none lg:rounded-none ${imageIsWideForDesktopCanvas ? "lg:h-auto lg:w-full" : "lg:h-full lg:w-auto"} ${pendingSelection ? "cursor-default" : "cursor-crosshair ring-2 ring-[#2F9E5F]/20"}`}
              style={{ aspectRatio: imageAspectRatio }}
            >
              {image ? <PreviewImage src={image} alt="Portrait to annotate" className="h-full w-full rounded-[8px] object-contain lg:rounded-none" onLoad={handleImageLoad} /> : null}
              <SelectionOverlays notes={overlayNotes} />
              {pendingSelection ? (
                <PendingModificationEditor
                  number={pendingNumber}
                  value={pendingText}
                  onChange={setPendingText}
                  onCancel={cancelPending}
                  onSend={sendPending}
                  className="absolute z-20 hidden w-[292px] lg:block"
                  style={composerStyle}
                />
              ) : null}
            </div>
          </div>

          {pendingSelection ? (
            <PendingModificationEditor
              number={pendingNumber}
              value={pendingText}
              onChange={setPendingText}
              onCancel={cancelPending}
              onSend={sendPending}
              className="lg:hidden"
            />
          ) : null}

          <div className="border-t border-[#E5DCCF] pt-5 lg:border-0 lg:pt-0">
            <h3 className="flex items-center gap-2 text-[22px] font-bold leading-[30px] text-[#2A201C] lg:font-semibold lg:text-[#2B211B]">
              Modification notes
              {notes.length ? <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#C3AA87] px-1 text-[12px] font-bold leading-none text-white">{notes.length}</span> : null}
            </h3>
            <p className="mt-2 text-[13px] leading-[18px] text-[#6F6055] lg:text-[12px] lg:text-[#7B6B5C]">
              Each point or selected area creates one numbered note for the artist.
            </p>
            <div className="mt-[18px] hidden h-px bg-[#DCCFBC] lg:block" />
            <div className="mt-4 grid gap-3 lg:mt-6">
              {notes.length ? notes.map((note,index) => (
                <article key={note.id} className="relative min-h-[90px] rounded-[8px] border border-[#DCCFBC] bg-white/[0.86] px-[15px] py-[11px] pr-10">
                  <h4 className="text-[14px] font-semibold leading-5 text-[#241C16]">#{index + 1} Modification</h4>
                  <p className="mt-[6px] text-[13px] leading-5 text-[#5F5147]">{note.text}</p>
                  <button
                    type="button"
                    onClick={() => setNotes((current) => current.filter((row) => row.id !== note.id))}
                    className="absolute right-[10px] top-[7px] flex h-11 w-11 items-center justify-center text-[#9A3E32]"
                    aria-label={`Remove modification note ${index + 1}`}
                  >
                    <X size={18} strokeWidth={1.7} aria-hidden="true" />
                  </button>
                </article>
              )) : (
                <div className="min-h-[104px] rounded-[6px] border border-[#E1CCAC] bg-[#FCF8F4] px-[15px] py-[14px] text-left">
                  <p className="text-[16px] font-semibold leading-[21px] text-[#2A201C]">No point or area selected yet</p>
                  <p className="mt-2 text-[14px] leading-[19px] text-[#6F6055]">Click a point or drag to select an area, then describe what should be adjusted.</p>
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={!complete || busy}
              onClick={() => setConfirmOpen(true)}
              className="mt-8 inline-flex min-h-12 w-full items-center justify-center rounded-[7px] bg-[#31271F] px-5 text-[15px] font-semibold leading-5 text-white transition-colors hover:bg-[#241C16] disabled:cursor-not-allowed disabled:bg-[#BDB9B6] lg:rounded-[8px] lg:text-[16px] lg:font-medium lg:leading-[22px]"
            >
              Submit Modification Request
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="ui-outline-control mt-[14px] inline-flex min-h-12 w-full items-center justify-center rounded-[7px] border border-[#E1CCAC] bg-white px-5 text-[15px] font-semibold leading-5 text-[#2A201C] transition-colors lg:mt-4 lg:min-h-[50px] lg:rounded-[8px] lg:border-[#DAC9B2] lg:text-[16px] lg:font-medium lg:leading-[22px] lg:text-[#231D1A]"
            >
              Back to Review
            </button>
            {error ? <p role="alert" className="mt-3 text-sm text-[#B42318]">{error}</p> : null}
          </div>
        </div>
      </section>
      {confirmOpen ? (
        <ModificationConfirmationDialog
          busy={busy}
          error={error}
          onClose={() => setConfirmOpen(false)}
          onConfirm={() => void onSubmit(notes)}
        />
      ) : null}
    </div>
  );
}

function PendingModificationEditor({
  number,
  value,
  onChange,
  onCancel,
  onSend,
  className = "",
  style,
}: {
  number: number;
  value: string;
  onChange: (value: string) => void;
  onCancel: () => void;
  onSend: () => void;
  className?: string;
  style?: CSSProperties;
}) {
  const canSend = Boolean(value.trim());

  return (
    <form
      className={`min-h-[180px] rounded-[8px] border border-[#D8C8B6] bg-white p-[17px] shadow-[0_10px_24px_-8px_rgba(43,33,27,0.18)] ${className}`}
      style={style}
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend) onSend();
      }}
    >
      <p className="text-[14px] font-semibold leading-5 text-[#2B211B]">#{number} Modification</p>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Describe the modification needed..."
        aria-label={`Modification note ${number}`}
        className="modification-composer__textarea mt-[10px] h-[70px] w-full resize-none rounded-[6px] border border-[#D8C8B6] bg-[#FFFDF9] px-[13px] py-2 text-[16px] leading-[22px] text-[#2B211B] outline-none placeholder:text-[#9A8B7B] lg:text-[13px] lg:leading-[19px]"
      />
      <div className="mt-2 flex items-center justify-between">
        <button
          type="button"
          onClick={onCancel}
          className="modification-composer__action relative inline-flex h-9 min-h-9 w-20 items-center justify-center rounded-[6px] border border-[#DCCFBC] bg-white/[0.72] px-3 font-medium text-[#63523A] before:absolute before:-inset-y-1 before:inset-x-0 before:content-['']"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={!canSend}
          className="modification-composer__action relative inline-flex h-9 min-h-9 w-20 items-center justify-center rounded-[6px] bg-[#33251D] px-3 font-semibold text-white before:absolute before:-inset-y-1 before:inset-x-0 before:content-[''] disabled:bg-[#BDB9B6]"
        >
          Send
        </button>
      </div>
    </form>
  );
}

function SelectionOverlays({ notes, activeId }: { notes: ModificationNote[]; activeId?: string }) {
  return <>{notes.map((note,index) => {
    const isPoint = note.selection.width === 0 && note.selection.height === 0;
    if (isPoint) {
      return (
        <span
          key={note.id}
          className="pointer-events-none absolute z-10 flex h-[24px] w-[24px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-[#D6534C] text-[11px] font-bold text-white shadow-[0_2px_7px_rgba(43,33,27,0.35)]"
          style={{ left: `${note.selection.x}%`, top: `${note.selection.y}%` }}
        >
          {index + 1}
        </span>
      );
    }
    return (
      <span
        key={note.id}
        className={`pointer-events-none absolute border-2 ${activeId === note.id ? "border-[#D6534C] bg-[#D6534C]/12" : "border-[#3B9463] bg-[#3B9463]/10"}`}
        style={{ left: `${note.selection.x}%`, top: `${note.selection.y}%`, width: `${note.selection.width}%`, height: `${note.selection.height}%` }}
      >
        <span className="absolute right-[-11px] top-1/2 flex h-[22px] w-[22px] -translate-y-1/2 items-center justify-center rounded-full border border-white bg-[#D6534C] text-[11px] font-bold text-white">{index + 1}</span>
      </span>
    );
  })}</>;
}

function AnnotatedImage({
  src,
  notes,
  activeId,
  className = "aspect-square",
  fit = "cover",
}: {
  src: string;
  notes: ModificationNote[];
  activeId?: string;
  className?: string;
  fit?: "cover" | "review";
}) {
  const [imageAspectRatio, setImageAspectRatio] = useState(799 / 1200);
  const imageIsWideForReview = imageAspectRatio > 732 / 466;

  const handleImageLoad = (event: ReactSyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth, naturalHeight } = event.currentTarget;
    if (naturalWidth > 0 && naturalHeight > 0) {
      setImageAspectRatio(naturalWidth / naturalHeight);
    }
  };

  if (fit === "review") {
    return (
      <div className={`relative flex w-full items-center justify-center overflow-hidden rounded-[8px] bg-[#EFE8DD] p-4 lg:h-[506px] lg:p-5 ${className}`}>
        <div
          className={`relative w-full overflow-hidden ${imageIsWideForReview ? "lg:h-auto lg:w-full" : "lg:h-full lg:w-auto"}`}
          style={{ aspectRatio: imageAspectRatio }}
        >
          {src ? <PreviewImage src={src} alt="Portrait with modification annotations" className="h-full w-full object-contain" onLoad={handleImageLoad} /> : null}
          <SelectionOverlays notes={notes} activeId={activeId} />
        </div>
      </div>
    );
  }

  return <div className={`relative overflow-hidden rounded-[6px] bg-[#EFE8DD] ${className}`}>{src ? <PreviewImage src={src} alt="Portrait with modification annotations" className="h-full w-full object-cover" /> : null}<SelectionOverlays notes={notes} activeId={activeId} /></div>;
}

function ApprovalDialog({ image, busy, error, onClose, onConfirm }: { image: string; busy: boolean; error: string; onClose: () => void; onConfirm: () => Promise<void> }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="approval-confirmation-title"
        aria-describedby="approval-confirmation-description"
        className="w-full max-w-[358px] rounded-[8px] border border-[#DCCFBC] bg-[#FBF8F3] px-[15px] pb-[23px] pt-[23px] shadow-[0_22px_54px_rgba(20,14,10,0.22)] lg:min-h-[382px] lg:max-w-[520px] lg:px-[31px] lg:pb-[32px] lg:pt-[28px]"
      >
        <p className="text-[12px] font-semibold leading-[15px] tracking-[1px] text-[#938575] lg:text-[11px] lg:leading-4">
          FINAL APPROVAL
        </p>
        <h2
          id="approval-confirmation-title"
          className="mt-4 text-[24px] font-semibold leading-[29px] text-[#2A201C] lg:mt-3 lg:text-[22px] lg:leading-8 lg:text-[#2B211C]"
        >
          Approve this portrait?
        </h2>
        <p
          id="approval-confirmation-description"
          className="mt-4 text-[15px] leading-[22px] text-[#6F6055] lg:mt-[18px] lg:text-[14px] lg:leading-5 lg:text-[#66594E]"
        >
          Confirm that this is the final portrait you want us to prepare for shipment.
        </p>
        <div className="mt-5 flex items-center gap-4 rounded-[7px] border border-[#31271F] bg-white p-3">
          <div className="h-20 w-16 shrink-0 overflow-hidden rounded-[5px] bg-[#EFE8DD]">
            {image ? <PreviewImage src={image} alt="Portrait selected for final approval" className="h-full w-full object-cover" /> : null}
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold leading-4 tracking-[1px] text-[#806E5A]">YOU&apos;RE APPROVING</p>
            <p className="mt-1 text-[16px] font-semibold leading-5 text-[#2A201C]">This portrait as the final artwork</p>
            <p className="mt-1 text-[12px] leading-[17px] text-[#6F6055]">Confirm the version shown here.</p>
          </div>
        </div>
        <p className="mt-4 text-[12px] leading-[18px] text-[#6F6055]">
          <strong className="font-semibold text-[#4A3D34]">After approval:</strong> Revision requests close and the studio begins shipment preparation. Tracking is sent once it ships.
        </p>
        {error ? <p role="alert" className="mt-3 text-sm text-[#B42318]">{error}</p> : null}
        <div className="mt-6 grid gap-[14px] lg:mt-7 lg:grid-cols-2 lg:gap-4">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="ui-outline-control order-2 inline-flex min-h-12 items-center justify-center rounded-[7px] border border-[#E1CCAC] bg-white px-5 text-[15px] font-medium leading-5 text-[#2A201C] transition-colors disabled:cursor-not-allowed disabled:text-[#AAA4A0] lg:order-1 lg:rounded-[8px] lg:border-[#DCCFBC] lg:bg-white/70 lg:text-[14px] lg:leading-[17px] lg:text-[#35261E]"
          >
            Back to Review
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm()}
            className="order-1 inline-flex min-h-12 items-center justify-center rounded-[7px] bg-[#31271F] px-5 text-[15px] font-medium leading-5 text-white transition-colors hover:bg-[#241C16] disabled:cursor-not-allowed disabled:bg-[#BDB9B6] lg:order-2 lg:rounded-[8px] lg:text-[14px] lg:leading-[17px]"
            aria-busy={busy}
          >
            {busy ? "Submitting..." : "Confirm Approval"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ModificationConfirmationDialog({
  busy,
  error,
  onClose,
  onConfirm,
}: {
  busy: boolean;
  error: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modification-confirmation-title"
        aria-describedby="modification-confirmation-description"
        className="w-full max-w-[358px] rounded-[8px] border border-[#DCCFBC] bg-[#FBF8F3] px-[15px] pb-[23px] pt-[23px] shadow-[0_22px_54px_rgba(20,14,10,0.22)] lg:min-h-[382px] lg:max-w-[520px] lg:px-[31px] lg:pb-[32px] lg:pt-[28px]"
      >
        <p className="text-[12px] font-semibold leading-[15px] tracking-[1px] text-[#938575] lg:text-[11px] lg:leading-4">
          FINAL CHECK
        </p>
        <h2
          id="modification-confirmation-title"
          className="mt-4 text-[24px] font-semibold leading-[29px] text-[#2A201C] lg:mt-3 lg:text-[22px] lg:leading-8 lg:text-[#2B211C]"
        >
          Submit modification request?
        </h2>
        <p
          id="modification-confirmation-description"
          className="mt-4 text-[15px] leading-[22px] text-[#6F6055] lg:mt-[18px] lg:min-h-[48px] lg:text-[14px] lg:leading-5 lg:text-[#66594E]"
        >
          Submitting locks these notes and sends them to the artist for revision.
        </p>
        {error ? <p role="alert" className="mt-3 text-sm text-[#B42318]">{error}</p> : null}
        <div className="mt-6 grid gap-[14px] lg:mt-[31px] lg:grid-cols-2 lg:gap-4">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="ui-outline-control order-2 inline-flex min-h-12 items-center justify-center rounded-[7px] border border-[#E1CCAC] bg-white px-5 text-[15px] font-medium leading-5 text-[#2A201C] transition-colors disabled:cursor-not-allowed disabled:text-[#AAA4A0] lg:order-1 lg:rounded-[8px] lg:border-[#DCCFBC] lg:bg-white/70 lg:text-[14px] lg:leading-[17px] lg:text-[#35261E]"
          >
            Back to Edit Notes
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="order-1 inline-flex min-h-12 items-center justify-center rounded-[7px] bg-[#31271F] px-5 text-[15px] font-medium leading-5 text-white transition-colors hover:bg-[#241C16] disabled:cursor-not-allowed disabled:bg-[#BDB9B6] lg:order-2 lg:rounded-[8px] lg:text-[14px] lg:leading-[17px]"
            aria-busy={busy}
          >
            {busy ? "Submitting..." : "Submit Request"}
          </button>
        </div>
        <div className="mt-5 border-t border-[#E5DCCF] pt-4 lg:mt-5 lg:pt-[15px]">
          <p className="text-[13px] font-semibold leading-[18px] text-[#4A3D34] lg:text-[12px] lg:leading-[17px]">
            Revision In Progress
          </p>
          <p className="mt-1 text-[13px] leading-[19px] text-[#786B60] lg:text-[12px] lg:leading-[17px] lg:text-[#776B60]">
            After submission, the order returns to artist work and the review button is disabled until the revised portrait is ready.
          </p>
        </div>
      </div>
    </div>
  );
}

function VersionHistoryDialog({ order, onClose }: { order: AccountOrder; onClose: () => void }) {
  const versions = order.artworkVersions.length ? order.artworkVersions : [{ id:"current", label:"FINAL PORTRAIT", title:"Final Portrait", subtitle:"Current artwork", imageUrl:artworkUrl(order), approved:true, notes:order.modificationNotes }];
  const initial = versions.find((version) => version.notes.length) || versions[0];
  const [selectedId, setSelectedId] = useState(initial.id);
  const [activeNote, setActiveNote] = useState<string | undefined>();
  const selected = versions.find((version) => version.id === selectedId) || initial;
  return <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#241C16]/55 px-4 py-10 lg:p-6"><section role="dialog" aria-modal="true" aria-labelledby="history-title" className="flex max-h-[calc(100dvh-80px)] w-full max-w-[1110px] flex-col overflow-hidden rounded-[8px] border border-[#DCCFBC] bg-[#FFFDFB] shadow-[0_30px_80px_rgba(20,14,10,0.35)] lg:max-h-[calc(100dvh-48px)]"><header className="flex items-center justify-between border-b border-[#E7DCCC] px-4 py-4 lg:px-6"><div className="lg:flex lg:items-center lg:gap-12"><h2 id="history-title" className="text-[24px] font-bold lg:text-xl">Version history</h2><p className="hidden text-sm text-[#6C6054] lg:block">Review each artwork version, its marked areas, and the notes behind the final approval.</p></div><button type="button" onClick={onClose} className="flex h-11 w-11 items-center justify-center" aria-label="Close version history"><X /></button></header><div className="grid min-h-0 flex-1 gap-6 overflow-y-auto p-4 lg:grid-cols-[minmax(0,640px)_374px] lg:p-6"><div><div className="rounded-[8px] bg-[#F3ECE2] p-4"><AnnotatedImage src={selected.imageUrl || artworkUrl(order)} notes={selected.notes} activeId={activeNote} className="aspect-[326/224] lg:aspect-square" /></div><p className="mt-3 hidden text-xs text-[#6C6054] lg:block">Click a note on the right to highlight its matching area on the portrait.</p></div><aside><h3 className="text-[22px] font-bold lg:text-xl">Versions</h3><div className="mt-4 grid gap-4">{versions.map((version) => <VersionCard key={version.id} version={version} expanded={selectedId === version.id} onToggle={() => {setSelectedId(version.id);setActiveNote(undefined);}} onNote={setActiveNote} />)}</div></aside></div><span className="mx-auto mb-3 h-1 w-[70px] rounded-full bg-[#E5DCCF] lg:hidden" /></section></div>;
}

function VersionCard({ version, expanded, onToggle, onNote }: { version: ArtworkVersion; expanded: boolean; onToggle: () => void; onNote: (id: string) => void }) {
  const requests = version.requests?.length
    ? version.requests
    : version.notes.length
      ? [{ id: `${version.id}-request`, notes: version.notes }]
      : [];
  return <article className={`rounded-[6px] border bg-white p-4 ${expanded ? "border-[#31271F]" : "border-[#DCCFBC]"}`}><button type="button" onClick={onToggle} className="flex min-h-11 w-full items-center gap-3 text-left"><span className={`h-2 w-2 rounded-full ${version.approved ? "bg-[#2F8A55]" : "bg-[#31271F]"}`} /><span className="min-w-0 flex-1"><span className="block text-[10px] font-semibold text-[#806E5A]">{version.label}</span><strong className="mt-1 block text-base">{version.title}</strong><span className="mt-1 block text-xs text-[#6C6054]">{version.subtitle}</span></span>{expanded ? <Minus size={18} /> : <Plus size={18} />}</button>{expanded && requests.length ? <div className="mt-4 grid gap-4 border-t border-[#E7DCCC] pt-4">{requests.map((request, requestIndex) => <section key={request.id}><h4 className="text-xs font-semibold text-[#806E5A]">Request {requestIndex + 1}{request.createdAt ? ` · ${new Date(request.createdAt).toLocaleDateString()}` : ""}</h4><ol className="mt-2 grid gap-2">{request.notes.map((note,index) => <li key={note.id}><button type="button" onClick={() => onNote(note.id)} className="flex min-h-11 w-full items-start gap-3 text-left text-sm leading-5 text-[#6C6054]"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#D6534C] text-[10px] font-bold text-white">{index+1}</span>{note.text}</button></li>)}</ol></section>)}</div> : null}</article>;
}

function FullScreenPreview({ image, video, onClose }: { image: string; video?: string; onClose: () => void }) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const fullScreenImageRef = useRef<HTMLImageElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [onClose]);

  const clampOffset = useCallback((nextOffset: { x: number; y: number }, nextZoom: number) => {
    const viewport = viewportRef.current;
    const previewImage = fullScreenImageRef.current;
    if (!viewport || !previewImage || nextZoom <= 1) return { x: 0, y: 0 };
    const maxX = Math.max(0, (previewImage.offsetWidth * nextZoom - viewport.clientWidth) / 2);
    const maxY = Math.max(0, (previewImage.offsetHeight * nextZoom - viewport.clientHeight) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, nextOffset.x)),
      y: Math.min(maxY, Math.max(-maxY, nextOffset.y)),
    };
  }, []);

  const applyZoom = useCallback((nextZoomValue: number, clientX?: number, clientY?: number) => {
    const nextZoom = Math.min(3, Math.max(1, Number(nextZoomValue.toFixed(2))));
    const viewport = viewportRef.current;
    let nextOffset = offset;
    if (viewport && clientX != null && clientY != null && zoom > 0) {
      const bounds = viewport.getBoundingClientRect();
      const pointerX = clientX - bounds.left - bounds.width / 2;
      const pointerY = clientY - bounds.top - bounds.height / 2;
      const ratio = nextZoom / zoom;
      nextOffset = {
        x: pointerX - (pointerX - offset.x) * ratio,
        y: pointerY - (pointerY - offset.y) * ratio,
      };
    } else if (zoom > 0) {
      const ratio = nextZoom / zoom;
      nextOffset = { x: offset.x * ratio, y: offset.y * ratio };
    }
    setZoom(nextZoom);
    setOffset(clampOffset(nextOffset, nextZoom));
  }, [clampOffset, offset, zoom]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || video) return;
    const handleNativeWheel = (event: WheelEvent) => {
      event.preventDefault();
      applyZoom(zoom + (event.deltaY < 0 ? 0.25 : -0.25), event.clientX, event.clientY);
    };
    viewport.addEventListener("wheel", handleNativeWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", handleNativeWheel);
  }, [applyZoom, video, zoom]);

  const zoomOut = () => applyZoom(zoom - 0.5);
  const zoomIn = () => applyZoom(zoom + 0.5);
  const resetZoom = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };
  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (video || zoom <= 1 || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, originX: offset.x, originY: offset.y };
    setDragging(true);
  };
  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setOffset(clampOffset({
      x: drag.originX + event.clientX - drag.startX,
      y: drag.originY + event.clientY - drag.startY,
    }, zoom));
  };
  const stopDragging = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId && event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
    setDragging(false);
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={video ? "Full-screen studio video" : "Full-screen portrait"} className="fixed inset-0 z-[110] bg-[#241C16]">
      <button
        type="button"
        onClick={onClose}
        className="absolute right-4 top-4 z-20 flex h-11 w-11 items-center justify-center rounded-[8px] bg-black/55 text-white shadow-[0_8px_24px_rgba(0,0,0,0.24)] hover:bg-black/75 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        aria-label={video ? "Close full-screen studio video" : "Close full-screen portrait"}
      >
        <X size={22} aria-hidden="true" />
      </button>

      <div className="flex h-full w-full items-center justify-center overflow-hidden p-5 pb-24 pt-20 lg:p-8 lg:pb-24 lg:pt-20">
        {video ? (
          <video src={video} poster={image} controls autoPlay preload="metadata" playsInline className="max-h-full max-w-full object-contain" />
        ) : (
          <div
            ref={viewportRef}
            className={`flex h-full w-full touch-none items-center justify-center overflow-hidden ${zoom > 1 ? dragging ? "cursor-grabbing" : "cursor-grab" : "cursor-default"}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={stopDragging}
            onPointerCancel={stopDragging}
            aria-label={zoom > 1 ? "Zoomed portrait. Drag to inspect other areas." : "Portrait preview"}
          >
            {/* Shopify media URLs are dynamic and cannot be enumerated in next.config. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={fullScreenImageRef}
              src={image}
              alt="Full-screen portrait"
              width={799}
              height={1200}
              draggable="false"
              className="pointer-events-none max-h-full max-w-full select-none object-contain"
              style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`, transition: dragging ? "none" : "transform 180ms ease-out" }}
            />
          </div>
        )}
      </div>

      {!video ? (
        <div className="absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-[8px] border border-white/15 bg-black/60 p-1.5 text-white shadow-[0_8px_24px_rgba(0,0,0,0.28)] backdrop-blur">
          <button type="button" onClick={zoomOut} disabled={zoom <= 1} className="flex h-11 w-11 items-center justify-center rounded-[6px] hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-35" aria-label="Zoom out"><Minus size={18} aria-hidden="true" /></button>
          <button type="button" onClick={resetZoom} className="min-h-11 min-w-[72px] rounded-[6px] px-3 text-sm font-semibold tabular-nums hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white" aria-label="Reset zoom to 100 percent">{Math.round(zoom * 100)}%</button>
          <button type="button" onClick={zoomIn} disabled={zoom >= 3} className="flex h-11 w-11 items-center justify-center rounded-[6px] hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-35" aria-label="Zoom in"><Plus size={18} aria-hidden="true" /></button>
        </div>
      ) : null}
    </div>
  );
}

function GiftMessageDialog({
  initialMessage,
  senderName,
  busy,
  error,
  readOnly,
  onClose,
  onSave,
}: {
  initialMessage: GiftMessage | null;
  senderName: string;
  busy: boolean;
  error: string;
  readOnly: boolean;
  onClose: () => void;
  onSave: (message: GiftMessage) => Promise<void>;
}) {
  const messageLimit = 240;
  const [title, setTitle] = useState(initialMessage?.title ?? "A gift for you");
  const [sender, setSender] = useState(initialMessage?.sender ?? senderName);
  const [recipient, setRecipient] = useState(initialMessage?.recipient ?? "");
  const [message, setMessage] = useState(initialMessage?.message ?? "");
  const canSave = Boolean(title.trim() && sender.trim() && recipient.trim() && message.trim());

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [busy, onClose]);

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center overflow-y-auto bg-[#241C16]/[0.62] p-4 backdrop-blur-sm sm:p-6">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="gift-message-title"
        className={`mx-auto max-h-[calc(100dvh-32px)] w-full overflow-y-auto overscroll-contain rounded-[8px] border border-[#DCCFBC] bg-[#FFFDFB] shadow-[0_30px_80px_rgba(20,14,10,0.35)] sm:max-h-[calc(100dvh-48px)] ${readOnly ? "max-w-[640px]" : "max-w-[1040px]"}`}
      >
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E6DAC9] bg-[#FFFDFB]/95 px-5 py-4 backdrop-blur lg:static lg:px-8 lg:py-5">
          <div>
            <h2 id="gift-message-title" className="text-xl font-semibold text-[#241C16] lg:text-2xl">
              {readOnly ? "Gift message" : initialMessage ? "Edit gift message" : "Add a gift message"}
            </h2>
            <p className="mt-1 text-xs text-[#776A5D] lg:text-sm">
              {readOnly ? "This message was included with the portrait." : "A printed card will be included with the portrait."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] text-[#31271F] transition-colors hover:bg-[#F3EBDE]"
            aria-label="Close gift message"
          >
            <X size={22} aria-hidden="true" />
          </button>
        </header>

        <div className={readOnly ? "block" : "grid lg:grid-cols-[minmax(0,430px)_minmax(0,1fr)]"}>
          <aside className={`bg-[#F2E8DB] p-5 lg:p-8 ${readOnly ? "" : "border-b border-[#E0D1BD] lg:border-b-0 lg:border-r"}`}>
            <div className="mb-3 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.14em] text-[#776A5D]">
              <span>Card preview</span>
              <span className="flex items-center gap-1.5 normal-case tracking-normal text-[#8A5A68]"><span className="h-1.5 w-1.5 rounded-full bg-[#A85F70]" />Live</span>
            </div>
            <div className="relative min-h-[224px] overflow-hidden rounded-[6px] border border-[#D7C5AF] bg-[#FFFCF8] px-6 py-6 shadow-[0_18px_45px_rgba(71,49,32,0.12)] lg:min-h-[456px] lg:px-9 lg:py-10">
              <div className="absolute inset-x-0 top-0 h-1 bg-[#8C4E5F]" aria-hidden="true" />
              <div className="flex h-full min-h-[176px] flex-col text-center lg:min-h-[376px]">
                <Gift className="mx-auto text-[#9A596A]" size={30} strokeWidth={1.6} aria-hidden="true" />
                <p className="mt-3 font-serif text-[26px] leading-8 text-[#522F38] lg:mt-7 lg:text-[30px]">
                  {title || "A gift for you"}
                </p>
                <p className="mx-auto mt-3 max-w-[32ch] whitespace-pre-line text-[13px] leading-5 text-[#5F564B] lg:mt-7 lg:text-sm lg:leading-7">
                  {message || "Your personal message will appear here."}
                </p>
                <div className="mt-auto grid grid-cols-2 gap-4 border-t border-[#E6DAC9] pt-4 text-left text-xs lg:pt-5">
                  <div className="min-w-0"><span className="block text-[#927F6B]">To</span><strong className="mt-1 block truncate font-semibold text-[#382D25]">{recipient || "Recipient"}</strong></div>
                  <div className="min-w-0 text-right"><span className="block text-[#927F6B]">From</span><strong className="mt-1 block truncate font-semibold text-[#382D25]">{sender || senderName || "Your name"}</strong></div>
                </div>
              </div>
            </div>
            {readOnly ? (
              <div className="mt-5 flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="ui-outline-control min-h-12 min-w-[112px] rounded-[8px] border border-[#D8CBB8] bg-white px-5 text-sm font-semibold text-[#31271F] transition-colors"
                >
                  Close
                </button>
              </div>
            ) : null}
          </aside>

          {!readOnly ? <form
            className="space-y-5 p-5 pb-0 lg:p-8"
            onSubmit={(event) => {
              event.preventDefault();
              if (!canSave || busy) return;
              void onSave({
                title: title.trim(),
                sender: sender.trim(),
                recipient: recipient.trim(),
                message: message.trim(),
              });
            }}
          >
            <div>
              <h3 className="text-xl font-semibold text-[#241C16]">Personalize the card</h3>
              <p className="mt-1 text-sm leading-6 text-[#776A5D]">Use the preview to check exactly how your note will look.</p>
            </div>
            <label className="block text-sm font-semibold text-[#2D241B]">
              <span className="mb-2 block">Title *</span>
              <input required maxLength={48} value={title} onChange={(event) => setTitle(event.target.value)} className={getInputClasses("gift-message-dialog__control min-h-[50px] bg-white")} />
            </label>
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-[#2D241B]">
                <span className="mb-2 block">Recipient name *</span>
                <input required maxLength={40} value={recipient} onChange={(event) => setRecipient(event.target.value)} className={getInputClasses("gift-message-dialog__control min-h-[50px] bg-white")} placeholder="Their name" />
              </label>
              <label className="block text-sm font-semibold text-[#2D241B]">
                <span className="mb-2 block">Your name *</span>
                <input required maxLength={40} value={sender} onChange={(event) => setSender(event.target.value)} className={getInputClasses("gift-message-dialog__control min-h-[50px] bg-white")} placeholder="Your name" />
              </label>
            </div>
            <label className="block text-sm font-semibold text-[#2D241B]">
              <span className="mb-2 flex items-center justify-between gap-4"><span>Your message *</span><span className="font-normal text-[#8A7D70]">{message.length}/{messageLimit}</span></span>
              <textarea
                required
                maxLength={messageLimit}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                className={getInputClasses("gift-message-dialog__control min-h-[126px] resize-y bg-white leading-6")}
                placeholder="Write a personal note for the recipient."
              />
            </label>
            {error ? <p role="alert" className="text-sm font-medium leading-5 text-[#A33A32]">{error}</p> : null}
            <div className="sticky bottom-0 -mx-5 flex gap-3 border-t border-[#E6DAC9] bg-[#FFFDFB]/95 px-5 py-4 backdrop-blur lg:static lg:mx-0 lg:justify-end lg:bg-transparent lg:px-0 lg:pb-0 lg:pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="ui-outline-control min-h-12 flex-1 whitespace-nowrap rounded-[8px] border border-[#D8CBB8] bg-white px-3 text-sm font-semibold text-[#31271F] transition-colors sm:px-5 lg:flex-none"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!canSave || busy}
                className="min-h-12 flex-[1.4] whitespace-nowrap rounded-[8px] bg-[#31271F] px-3 text-sm font-semibold text-[#FBF8F3] transition-colors hover:bg-[#241C16] disabled:bg-[#B9AB99] sm:px-5 lg:flex-none"
                aria-busy={busy}
              >
                {busy ? "Saving..." : "Add Gift Message"}
              </button>
            </div>
          </form> : null}
        </div>
      </section>
    </div>
  );
}

function PreviewImage({ src, alt, className, onLoad, style }: { src: string; alt: string; className: string; onLoad?: (event: ReactSyntheticEvent<HTMLImageElement>) => void; style?: CSSProperties }) {
  // Shopify media URLs are dynamic and cannot be enumerated in next.config.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} width={799} height={1200} loading="eager" decoding="async" className={className} onLoad={onLoad} style={style} />;
}
