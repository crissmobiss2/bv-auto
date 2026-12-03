import "dotenv/config";
import { PrismaClient, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import { createAdapter } from "../src/lib/prisma";

const prisma = new PrismaClient({ adapter: createAdapter() });

async function main() {
  console.log("Seeding B&V Mobile Mechanic database...");

  // Every staff account needs a shop; API requests are scoped to it.
  let shop = await prisma.shop.findFirst({
    where: { isActive: true },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });
  if (!shop) {
    shop = await prisma.shop.create({
      data: {
        name: "B&V Mobile Mechanic",
        slug: "bv-mobile-mechanic",
        email: "bandvmobilemechanic@gmail.com",
        phone: "(360) 593-5691",
        address: "Bremerton, WA",
        city: "Bremerton",
        state: "WA",
        // Bremerton, WA combined sales tax (WA DOR, Oct-Dec 2026): 9.2%.
        // Washington taxes labor, so service lines are taxable too.
        taxRate: 0.092,
        laborTaxable: true,
        laborRate: 105,
        isDefault: true,
      },
    });
  } else {
    // Repair the placeholder shop created by an older migration/seed.
    const updates: Record<string, unknown> = {};
    if (shop.name === "My Shop" || shop.name === "B&V Mobile Auto") {
      updates.name = "B&V Mobile Mechanic";
    }
    // Older seeds placed the shop in Houston, TX.
    const legacyLocation = !shop.city || shop.city === "Houston" || shop.state === "TX";
    if (legacyLocation) {
      updates.city = "Bremerton";
      updates.state = "WA";
      updates.address = "Bremerton, WA";
    }
    // Washington requires sales tax on labor.
    if (shop.state === "WA" || updates.state === "WA") {
      updates.laborTaxable = true;
    }
    if (!shop.phone || ["5551234567", "5552345678"].includes(shop.phone.replace(/\D/g, ""))) {
      updates.phone = "(360) 593-5691";
    }
    if (!shop.email || shop.email === "service@bvauto.com") {
      updates.email = "bandvmobilemechanic@gmail.com";
    }
    if ([0, 0.0825, 8.25, 0.105].includes(Number(shop.taxRate))) {
      updates.taxRate = 0.092;
    }
    if (Number(shop.laborRate) === 0) {
      updates.laborRate = 105;
    }
    if (Object.keys(updates).length > 0) {
      shop = await prisma.shop.update({ where: { id: shop.id }, data: updates });
    }
  }

  // Create users
  const adminHash = await bcrypt.hash("admin123", 12);
  const techHash = await bcrypt.hash("tech123", 12);

  await prisma.user.upsert({
    where: { email: "admin@bvauto.com" },
    update: { shopId: shop.id },
    create: {
      name: "Brandon V.",
      email: "admin@bvauto.com",
      passwordHash: adminHash,
      role: UserRole.ADMIN,
      phone: "",
      shopId: shop.id,
    },
  });

  const tech = await prisma.user.upsert({
    where: { email: "marcus@bvauto.com" },
    update: { shopId: shop.id },
    create: {
      name: "Marcus Tech",
      email: "marcus@bvauto.com",
      passwordHash: techHash,
      role: UserRole.TECHNICIAN,
      phone: "",
      shopId: shop.id,
    },
  });

  await prisma.payrollRate.upsert({
    where: { userId: tech.id },
    update: {},
    create: { userId: tech.id, rateType: "HOURLY", hourlyRate: 30 },
  });

  console.log("Shop and users created.");

  // Create real parts vendors. Names must match src/lib/suppliers.ts so the
  // supplier directory recognises them; contact details are filled in per shop.
  await prisma.partsVendor.upsert({
    where: { id: "vendor-autozone" },
    update: { website: "https://www.autozonepro.com" },
    create: {
      id: "vendor-autozone",
      name: "AutoZone",
      contactName: "Local commercial counter",
      website: "https://www.autozonepro.com",
      notes: "Order through AutoZonePro.com with the shop's commercial account number.",
    },
  });

  await prisma.partsVendor.upsert({
    where: { id: "vendor-oreilly" },
    update: { website: "https://www.oreillypro.com" },
    create: {
      id: "vendor-oreilly",
      name: "O'Reilly Auto Parts",
      contactName: "Local commercial counter",
      website: "https://www.oreillypro.com",
      notes: "Order through O'Reilly Pro (also signs in through Nexpart).",
    },
  });

  console.log("Vendors created.");

  // Settings
  await prisma.settings.upsert({
    where: { key: "business" },
    update: {},
    create: {
      key: "business",
      value: {
        name: "B&V Mobile Mechanic",
        phone: "(360) 593-5691",
        email: "bandvmobilemechanic@gmail.com",
        address: "Bremerton, WA",
        taxRate: 9.2,
        laborRate: 105,
      },
      description: "Business configuration",
    },
  });

  console.log("✅ Seed completed successfully!");
  console.log("Login: admin@bvauto.com / admin123");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());