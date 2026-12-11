import { db } from "@/lib/db";
import type { PrismaClient } from "@prisma/client";

// Both configured clients expose the standard Prisma models. Keep a single
// model signature when the application's client uses the Accelerate extension.
export const communityDb = db as unknown as PrismaClient;
