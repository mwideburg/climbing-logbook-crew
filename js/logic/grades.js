// Grades. V0-V15 only; the database enforces it.

export const GRADES = Array.from({ length: 16 }, (_, i) => `V${i}`);

export function isGrade(value) {
    return GRADES.includes(value);
}
