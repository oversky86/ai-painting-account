import { NextRequest, NextResponse } from "next/server";
import { getValidSession } from "@/lib/auth";
import {
  normalizeShopDomain,
  publicShopKey,
  resolveRequestedShop,
} from "@/lib/shops";

/** Account icon: stay on this shop's /account, or send the visitor to Shopify login first. */
export async function GET(request: NextRequest) {
  const shop = resolveRequestedShop(request.nextUrl.searchParams.get("shop"));
  const shopKey = publicShopKey(shop.storeDomain);
  const accountPath = `/account?shop=${shopKey}`;
  const session = await getValidSession();
  const loggedIntoThisShop =
    Boolean(session?.accessToken) &&
    normalizeShopDomain(session?.shopDomain || "") === shop.storeDomain;

  if (loggedIntoThisShop) {
    return NextResponse.redirect(new URL(accountPath, request.url));
  }

  const login = new URL("/api/auth/login", request.url);
  login.searchParams.set("return_to", accountPath);
  login.searchParams.set("shop", shopKey);
  return NextResponse.redirect(login);
}
