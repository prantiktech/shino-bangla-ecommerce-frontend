import type { Metadata } from "next";
import { getSessionUserAction } from "@/app/(user)/actions/auth";
import { getAddressesAction } from "@/app/(user)/actions/addresses";
import { getCheckoutLocationsAction } from "@/app/(user)/actions/checkout";
import { getSettingsAction } from "@/app/(user)/actions/settings";
import { CheckoutClient } from "./_components/CheckoutClient";

export const metadata: Metadata = {
  title: "Secure Checkout",
  description: "Complete your order with cash on delivery or instant digital payment.",
};

export default async function CheckoutPage() {
  // Visitors check out as guests (2026-11-30); only signed-in shoppers have saved addresses.
  const { user } = await getSessionUserAction();

  const [addressesRes, locationsRes, settingsRes] = await Promise.all([
    user ? getAddressesAction() : Promise.resolve({ success: true as const, data: [] }),
    getCheckoutLocationsAction(),
    getSettingsAction(),
  ]);
  const phoneVerification = settingsRes.success ? Boolean(settingsRes.data.order_phone_verification) : false;

  const initialAddresses = addressesRes.success ? addressesRes.data : [];
  const locations = locationsRes.success
    ? locationsRes.data.map((l: any) => ({
        id: l.id,
        name: l.name,
      }))
    : [
        { id: 21, name: "Dhaka" },
        { id: 9, name: "Chattogram" },
        { id: 69, name: "Sylhet" },
        { id: 51, name: "Rajshahi" },
        { id: 35, name: "Khulna" },
        { id: 3, name: "Barishal" },
        { id: 60, name: "Rangpur" },
        { id: 46, name: "Mymensingh" },
      ];

  return <CheckoutClient initialAddresses={initialAddresses} locations={locations} phoneVerification={phoneVerification} />;
}
