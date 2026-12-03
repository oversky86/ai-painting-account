"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { LogOut } from "lucide-react";
import OrderWorkspace from "@/components/OrderWorkspace";
import {
  AccountFooter,
  StorefrontFooter,
  StorefrontHeader,
} from "@/components/StorefrontChrome";
import {
  AccountOverview,
  PaymentStatusPanel,
} from "@/components/LegacyAccountPanels";
import { createDesignPreviewOrder, designPreviewCustomer } from "@/lib/design-preview";
import { requestedShopKey, STOREFRONT_CREATE_PATH, withFlowResumeFlag } from "@/lib/storefront-paths";
import type {
  AccountOrder,
  AccountView,
  CustomerSummary,
  GiftMessage,
  ModificationNote,
  OrderStage,
} from "@/lib/types";

type PublicConfig = {
  storefrontUrl: string;
  nativeAccountUrl: string;
  nativeAccountProfileUrl: string;
  createPath: string;
  cartPath: string;
  storeDomain?: string;
};

type MeResponse = {
  ok: boolean;
  customer?: CustomerSummary;
  orders?: AccountOrder[];
  linkOrderId?: string;
  csrf?: string;
  config?: PublicConfig;
  shop?: string;
  error?: string;
};

const previewStages = new Set<OrderStage>([
  "artwork",
  "review",
  "revision",
  "framing",
  "shipping",
  "complete",
]);

function shopFromLocation() {
  if (typeof window === "undefined") return "prod";
  return requestedShopKey(new URLSearchParams(window.location.search).get("shop"));
}

function previewStageFromLocation(): OrderStage | null {
  if (typeof window === "undefined") return null;
  const previewEnabled =
    process.env.NODE_ENV !== "production" ||
    process.env.NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW === "true";
  if (!previewEnabled) return null;
  const value = new URLSearchParams(window.location.search).get("preview") as OrderStage | null;
  return value && previewStages.has(value) ? value : null;
}

function loginHref(returnPath?: string, shop?: string) {
  const path = returnPath || window.location.pathname || "/orders";
  const params = new URLSearchParams({ return_to: path });
  const key = shop || shopFromLocation();
  if (key) params.set("shop", key);
  return `/api/auth/login?${params.toString()}`;
}

function rememberShop(shop: string) {
  if (!shop || typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (url.searchParams.get("shop") === shop) return;
  url.searchParams.set("shop", shop);
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

function stripOrderToken() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("token")) return;
  url.searchParams.delete("token");
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

function parsedNotes(note?: string): ModificationNote[] {
  if (!note) return [];
  try {
    const parsed = JSON.parse(note) as { notes?: ModificationNote[] };
    return Array.isArray(parsed.notes) ? parsed.notes : [];
  } catch {
    return [];
  }
}

export default function AccountApp({ initialView = "orders" }: { initialView?: AccountView }) {
  const [activeView, setActiveView] = useState<AccountView>(initialView);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [customer, setCustomer] = useState<CustomerSummary | null>(null);
  const [orders, setOrders] = useState<AccountOrder[]>([]);
  const [csrf, setCsrf] = useState("");
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [designPreview, setDesignPreview] = useState(false);
  const [flowCached, setFlowCached] = useState(false);
  const [guest, setGuest] = useState(false);
  const [guestToken, setGuestToken] = useState("");
  const [guestOrderId, setGuestOrderId] = useState("");
  const [shopKey, setShopKey] = useState("prod");

  useLayoutEffect(() => {
    const shop = shopFromLocation();
    setShopKey(shop);
    rememberShop(shop);
  }, []);

  const reload = useCallback(async () => {
    const previewStage = previewStageFromLocation();
    if (previewStage) {
      const previewParams = new URLSearchParams(window.location.search);
      const hasVersionHistory = previewParams.get("history") === "1";
      const previewAction = previewParams.get("action");
      const previewOrder = createDesignPreviewOrder(previewStage, hasVersionHistory);
      const actionRequiredOrder =
        previewStage === "revision" &&
        (previewAction === "clarification" || previewAction === "rejected")
          ? {
              ...previewOrder,
              businessStatus: "customer_action_required",
              customerAction: {
                type: previewAction === "clarification" ? "clarification_required" as const : "request_rejected" as const,
                message: previewAction === "clarification"
                  ? "Please describe which facial details should stay closer to the original photo."
                  : "The requested background change is outside the approved portrait direction. Please submit a new request that keeps the original composition.",
                requestedAt: new Date().toISOString(),
              },
              canModify: true,
            }
          : previewOrder;
      setCustomer(designPreviewCustomer);
      setOrders([actionRequiredOrder]);
      setCsrf("design-preview");
      setConfig({
        storefrontUrl: "http://127.0.0.1:9292",
        nativeAccountUrl: "/account",
        nativeAccountProfileUrl: "/account/profile",
        createPath: STOREFRONT_CREATE_PATH,
        cartPath: "/cart",
      });
      setDesignPreview(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const shop = shopFromLocation();
      if (shop) setShopKey(shop);
      const meUrl = shop ? `/api/me?shop=${encodeURIComponent(shop)}` : "/api/me";
      const response = await fetch(meUrl, { credentials: "same-origin" });
      if (response.status === 401) {
        const params = new URLSearchParams(window.location.search);
        const token = params.get("token") || "";
        const link =
          window.location.pathname === "/orders" && token
            ? await fetch("/api/order-link", {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  token,
                  orderId: params.get("order") || "",
                }),
              })
            : null;
        if (link?.ok) {
          const opened = (await link.json()) as MeResponse;
          if (opened.ok && opened.customer) {
            setGuest(true);
            setGuestToken(token);
            setGuestOrderId(opened.linkOrderId || params.get("order") || "");
            setCustomer(opened.customer);
            setOrders(opened.orders || []);
            setCsrf(opened.csrf || "");
            setConfig(opened.config || null);
            setDesignPreview(false);
            setActiveView("orders");
            if (opened.shop) {
              setShopKey(opened.shop);
              rememberShop(opened.shop);
            }
            if (params.get("order")) setDetailOpen(true);
            stripOrderToken();
            return;
          }
        }
        window.location.href = loginHref(window.location.pathname, shop);
        return;
      }
      if (response.status === 409) {
        const mismatch = (await response.json()) as MeResponse;
        const params = new URLSearchParams({ return_to: window.location.pathname || "/orders" });
        const nextShop = mismatch.shop || shop;
        if (nextShop) params.set("shop", nextShop);
        window.location.href = `/api/auth/login?${params.toString()}`;
        return;
      }
      const json = (await response.json()) as MeResponse;
      if (!json.ok || !json.customer) throw new Error(json.error || "Failed to load account");
      if (json.shop) {
        setShopKey(json.shop);
        rememberShop(json.shop);
      }
      setGuest(false);
      setGuestOrderId("");
      setCustomer(json.customer);
      setOrders(json.orders || []);
      setCsrf(json.csrf || "");
      setConfig(json.config || null);
      setDesignPreview(false);
      stripOrderToken();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!guest) setActiveView(initialView);
  }, [initialView, guest]);

  useEffect(() => {
    if (!customer || designPreview) return;
    const shop = shopFromLocation();
    const query = shop ? `?shop=${encodeURIComponent(shop)}` : "";
    let cancelled = false;
    fetch(`/api/flow-cache${query}`, { credentials: "same-origin" })
      .then((response) => (response.ok ? response.json() : { cached: false }))
      .then((json: { cached?: boolean }) => {
        if (!cancelled) setFlowCached(!!json?.cached);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [customer, designPreview]);

  const storefrontUrl = config?.storefrontUrl || "";
  const createPath = config?.createPath || STOREFRONT_CREATE_PATH;
  const createUrl = storefrontUrl ? `${storefrontUrl}${createPath}` : "/";
  const flowEntryUrl = flowCached ? withFlowResumeFlag(createUrl) : createUrl;
  const cartUrl = storefrontUrl ? `${storefrontUrl}${config?.cartPath || "/cart"}` : "/cart";

  const openView = (view: AccountView) => {
    setActiveView(view);
    setDetailOpen(false);
    const url = new URL(window.location.href);
    url.searchParams.delete("order");
    const path = view === "orders" ? "/orders" : view === "payment-status" ? "/payment-status" : "/account";
    window.history.replaceState(null, "", `${path}${url.search}`);
  };

  async function apiPost(path: string, body: unknown) {
    const response = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify(body),
    });
    const json = await response.json().catch(() => ({ ok: false }));
    if (!response.ok || !json.ok) throw new Error(json.error || "Request failed");
    return json;
  }

  const handleReview = async (
    order: AccountOrder,
    action: "approve" | "modify",
    note?: string,
    notes?: ModificationNote[],
  ) => {
    if (designPreview) {
      setOrders((current) =>
        current.map((row) =>
          row.id === order.id
            ? {
                ...row,
                orderStage: action === "approve" ? "framing" : "revision",
                businessStatus:
                  action === "approve"
                    ? "prepare_shipment"
                    : "supplier_modification",
                reviewStatus:
                  action === "approve" ? "approved" : "modify_requested",
                modificationNotes:
                  action === "modify"
                    ? notes?.length
                      ? notes
                      : parsedNotes(note)
                    : row.modificationNotes,
                canReview: false,
                canModify: false,
              }
            : row,
        ),
      );
      return;
    }
    await apiPost(`/api/orders/${encodeURIComponent(order.id)}/review`, {
      action,
      note: note || "",
      notes: notes || [],
      orderName: order.name,
      orderLinkToken: guestToken,
    });
    await reload();
  };

  const handleSaveGift = async (order: AccountOrder, giftMessage: GiftMessage | null) => {
    if (designPreview) {
      setOrders((current) => current.map((row) => row.id === order.id ? { ...row, giftMessage } : row));
      return;
    }
    await apiPost(`/api/orders/${encodeURIComponent(order.id)}/gift`, { giftMessage });
    await reload();
  };

  const usesAccountFooter = !loading && Boolean(customer);
  const accountUnavailable = !loading && (Boolean(error) || !customer);
  const footerContext = detailOpen
    ? "order-detail"
    : activeView === "account"
      ? "account"
      : "orders";

  return (
    <div className="flex min-h-screen flex-col bg-[#FBF8F3] text-[#2D241B]">
      <StorefrontHeader storefrontUrl={storefrontUrl} createUrl={flowEntryUrl} cartUrl={cartUrl} cached={flowCached} shopKey={shopKey} />
      <main className={`mx-auto w-full max-w-[1280px] flex-1 px-4 sm:px-6 lg:px-10 ${accountUnavailable ? "flex flex-col justify-center py-12 lg:py-16" : `${usesAccountFooter ? "pb-12" : "pb-[120px]"} pt-[88px] ${detailOpen ? "lg:pt-[84px]" : "lg:pt-[112px]"}`}`}>
        {loading ? <p className="min-h-[240px] text-sm text-[#5F564B]" aria-live="polite">Loading your workspace…</p> : null}
        {accountUnavailable ? (
          <section className="rounded-[8px] border border-[#DCCFBC] bg-white p-6 lg:p-8">
            <h1 className="text-2xl font-semibold">Unable to load account</h1>
            <p className="mt-3 text-sm text-[#5F564B]">{error || "Please sign in again."}</p>
            <a href={loginHref("/orders", shopKey)} className="mt-6 inline-flex min-h-12 items-center rounded-[8px] bg-[#31271F] px-6 text-white">Sign in</a>
          </section>
        ) : null}
        {!loading && customer ? (
          <>
            {!detailOpen && !guest ? <AccountHero customer={customer} onSignOut={() => { window.location.href = "/api/auth/logout"; }} /> : null}
            {!detailOpen && !guest ? <AccountTabs activeView={activeView} onSelect={openView} /> : null}
            <section className={detailOpen ? "" : "mt-5"}>
              {guest || activeView === "orders" ? (
                <OrderWorkspace
                  orders={orders}
                  customer={customer}
                  guestLinkOrderId={guest ? guestOrderId : ""}
                  onCreate={() => { window.location.href = flowEntryUrl; }}
                  onReview={handleReview}
                  onSaveGift={handleSaveGift}
                  onDetailChange={setDetailOpen}
                />
              ) : null}
              {!guest && activeView === "payment-status" ? <PaymentStatusPanel accountOrders={orders} onCreate={() => { window.location.href = flowEntryUrl; }} /> : null}
              {!guest && activeView === "account" ? <AccountOverview customer={customer} profileUrl={config?.nativeAccountProfileUrl || config?.nativeAccountUrl || "#"} /> : null}
            </section>
          </>
        ) : null}
      </main>
      {usesAccountFooter ? (
        <AccountFooter storefrontUrl={storefrontUrl} context={footerContext} />
      ) : (
        <StorefrontFooter storefrontUrl={storefrontUrl} />
      )}
    </div>
  );
}

function AccountHero({ customer, onSignOut }: { customer: CustomerSummary; onSignOut: () => void }) {
  const fullName = `${customer.firstName} ${customer.lastName}`.trim();
  return <section className="lg:flex lg:items-end lg:justify-between"><div><h1 className="text-[28px] font-semibold leading-8 text-[#241C16] lg:text-[42px] lg:leading-[45px]">Welcome back, {customer.firstName || "friend"}</h1><p className="mt-2 text-sm text-[#5F564B] lg:mt-4 lg:text-base"><strong className="font-semibold text-[#241C16]">{fullName || customer.email}</strong><span className="mx-2 lg:mx-4">·</span>{customer.email}</p></div><button type="button" onClick={onSignOut} className="ui-outline-control hidden min-h-[50px] items-center gap-2 rounded-[8px] border border-[#DCCFBC] bg-white/70 px-5 text-base lg:inline-flex"><LogOut size={16} /> Sign Out</button></section>;
}

function AccountTabs({ activeView, onSelect }: { activeView: AccountView; onSelect: (view: AccountView) => void }) {
  const tabs: Array<[AccountView,string]> = [["orders","All Orders"],["payment-status","Payment Status"],["account","My Account"]];
  return <div className="mt-7 border-b border-[#DCCFBC] lg:mt-12"><div role="tablist" aria-label="Account views" className="flex justify-between gap-3 lg:justify-start lg:gap-7">{tabs.map(([view,label]) => <button key={view} type="button" role="tab" aria-selected={activeView === view} onClick={() => onSelect(view)} className={`relative min-h-11 pb-3 text-[15px] lg:text-base ${activeView === view ? "font-semibold text-[#241C16] after:absolute after:bottom-[-1px] after:left-0 after:h-1 after:w-full after:rounded-full after:bg-[#35261E]" : "text-[#5F564B]"}`}>{label}</button>)}</div></div>;
}
