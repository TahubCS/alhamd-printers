"use server";

import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const CategorySchema = z.object({
    name: z.string().trim().min(1, "Enter a category name").max(60, "Keep the name under 60 characters"),
    nameUrdu: z
        .string()
        .trim()
        .max(60, "Keep the name under 60 characters")
        .optional()
        .transform((value) => value || null),
});

export type ExpenseCategoryInput = z.input<typeof CategorySchema>;

function failureMessage(error: unknown, fallback: string): string {
    if (error instanceof z.ZodError) return error.issues[0].message;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return "A category with this name already exists";
    }
    console.error(fallback, error);
    return fallback;
}

function revalidateCategories() {
    revalidatePath("/settings");
    revalidatePath("/expenses");
}

export async function getExpenseCategories() {
    try {
        const categories = await prisma.expenseCategory.findMany({
            orderBy: [{ isActive: "desc" }, { name: "asc" }],
            include: { _count: { select: { expenses: true } } },
        });
        return {
            success: true,
            data: categories.map((c) => ({
                id: c.id,
                name: c.name,
                nameUrdu: c.nameUrdu,
                isActive: c.isActive,
                expenseCount: c._count.expenses,
            })),
        };
    } catch (error) {
        return { success: false, error: failureMessage(error, "Failed to fetch expense categories"), data: [] };
    }
}

/** Creates (id null) or renames a category. */
export async function saveExpenseCategory(id: string | null, input: ExpenseCategoryInput) {
    try {
        const data = CategorySchema.parse(input);
        const category = id
            ? await prisma.expenseCategory.update({ where: { id }, data })
            : await prisma.expenseCategory.create({ data });
        revalidateCategories();
        return { success: true, data: { id: category.id } };
    } catch (error) {
        return { success: false, error: failureMessage(error, "Failed to save the category") };
    }
}

/** Hidden categories stay on old expenses but are not offered for new ones. */
export async function setExpenseCategoryActive(id: string, isActive: boolean) {
    try {
        if (!isActive) {
            const activeCount = await prisma.expenseCategory.count({ where: { isActive: true, id: { not: id } } });
            if (activeCount === 0) return { success: false, error: "Keep at least one category available" };
        }
        await prisma.expenseCategory.update({ where: { id }, data: { isActive } });
        revalidateCategories();
        return { success: true };
    } catch (error) {
        return { success: false, error: failureMessage(error, "Failed to update the category") };
    }
}

/** Only a category no expense uses can be deleted; others can be hidden. */
export async function deleteExpenseCategory(id: string) {
    try {
        const category = await prisma.expenseCategory.findUnique({
            where: { id },
            include: { _count: { select: { expenses: true } } },
        });
        if (!category) return { success: false, error: "Category not found" };
        if (category._count.expenses > 0) {
            return { success: false, error: `"${category.name}" is used by ${category._count.expenses} expense(s). Hide it instead.` };
        }
        if (category.isActive && (await prisma.expenseCategory.count({ where: { isActive: true } })) <= 1) {
            return { success: false, error: "Keep at least one category available" };
        }
        await prisma.expenseCategory.delete({ where: { id } });
        revalidateCategories();
        return { success: true };
    } catch (error) {
        return { success: false, error: failureMessage(error, "Failed to delete the category") };
    }
}
