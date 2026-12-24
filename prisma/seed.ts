import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

interface StudentRow {
  rollNo: string;
  name: string;
  branch: string;
  section: string;
  tempPassword: string;
}

function loadStudents(): StudentRow[] {
  const filePath = path.join(__dirname, "mrdu-students.tsv");
  const raw = fs.readFileSync(filePath, "utf8");
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [rollNo, name, branch, section, tempPassword] = line.split("\t").map((s) => s.trim());
      return { rollNo, name, branch, section, tempPassword };
    });
}

async function main() {
  console.log("Resetting example data and seeding MRDU Exam Portal...");

  // Remove all old example users, classes, exams, attempts, answers, audit logs
  await prisma.auditLog.deleteMany();
  await prisma.answer.deleteMany();
  await prisma.attempt.deleteMany();
  await prisma.question.deleteMany();
  await prisma.exam.deleteMany();
  await prisma.classEnrollment.deleteMany();
  await prisma.classGroup.deleteMany();
  await prisma.user.deleteMany();

  const adminHash = await bcrypt.hash("Admin@123", 10);

  const admin = await prisma.user.create({
    data: {
      name: "MRDU Administrator",
      email: "admin@mrdu.edu.in",
      passwordHash: adminHash,
      role: "ADMIN",
      mustChangePassword: false,
    },
  });

  const students = loadStudents();
  console.log(`Loaded ${students.length} MRDU II Year students from mrdu-students.tsv`);

  // Create Branch & Section groups (e.g. CSE-A .. CSE-H)
  const sectionKeys = Array.from(new Set(students.map((s) => `${s.branch}::${s.section}`))).sort();
  const groupByKey = new Map<string, string>();

  for (const key of sectionKeys) {
    const [branch, section] = key.split("::");
    const code = `${branch}-${section}`.toUpperCase();
    const grp = await prisma.classGroup.create({
      data: {
        name: `${branch} — Section ${section}`,
        code,
        description: `MRDU II Year ${branch} Section ${section}`,
      },
    });
    groupByKey.set(key, grp.id);
  }

  // Hash passwords in parallel batches of 25 and insert students
  const BATCH_SIZE = 25;
  for (let i = 0; i < students.length; i += BATCH_SIZE) {
    const batch = students.slice(i, i + BATCH_SIZE);
    const hashed = await Promise.all(
      batch.map(async (s) => ({
        ...s,
        passwordHash: await bcrypt.hash(s.tempPassword, 10),
      }))
    );

    await prisma.user.createMany({
      data: hashed.map((s) => ({
        name: s.name,
        email: `${s.rollNo.toLowerCase()}@mrdu.edu.in`,
        rollNo: s.rollNo.toUpperCase(),
        studentClass: s.branch,
        branch: s.branch,
        year: "II Year",
        section: s.section,
        mustChangePassword: true,
        passwordHash: s.passwordHash,
        role: "STUDENT",
      })),
      skipDuplicates: true,
    });
    const emails = hashed.map((s) => `${s.rollNo.toLowerCase()}@mrdu.edu.in`);
    const createdUsers = await prisma.user.findMany({
      where: { email: { in: emails } },
      select: { id: true, email: true },
    });
    const idByEmail = new Map(createdUsers.map((u) => [u.email, u.id]));
    const enrollments = hashed
      .map((s) => {
        const classId = groupByKey.get(`${s.branch}::${s.section}`);
        const userId = idByEmail.get(`${s.rollNo.toLowerCase()}@mrdu.edu.in`);
        return classId && userId ? { classId, userId, roleInClass: "STUDENT" } : null;
      })
      .filter((e): e is { classId: string; userId: string; roleInClass: string } => e !== null);
    if (enrollments.length) {
      await prisma.classEnrollment.createMany({ data: enrollments, skipDuplicates: true });
    }
  }

  await prisma.auditLog.create({
    data: {
      actorId: admin.id,
      action: "USER_IMPORT",
      targetType: "User",
      targetId: "MRDU_II_YEAR",
      details: { count: students.length, campus: "MRDU", year: "II Year", sections: sectionKeys.length },
    },
  });

  console.log("MRDU Seed complete:");
  console.log(`  Admin    : ${admin.email} / Admin@123`);
  console.log(`  Sections : ${sectionKeys.length} (${Array.from(groupByKey.keys()).map((k) => k.replace("::", "-")).join(", ")})`);
  console.log(`  Students : ${students.length} (login with Roll No + Temporary Password)`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
