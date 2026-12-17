import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import * as fontkit from '@pdf-lib/fontkit';
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import QRCode from 'qrcode';
import { supabaseAdmin } from '@/lib/supabase';
import { chaptersContent } from '@/content/chaptersContent';
import {
  assignmentRequiresInstructorReview,
  getSubmissionPhase,
} from '@/lib/assignmentReview';
import { BUILT_IN_ASSIGNMENTS, ensureBuiltInAssignments } from '@/lib/builtInAssignments';

const CERTIFICATE_BUCKET = 'certificates';
const PROGRAMME_NAME = 'Bitcoin Education Program';
const CERTIFICATE_LIMIT_BYTES = 10 * 1024 * 1024;
const OPTIONAL_ASSIGNMENT_SLUG = 'intro-to-bitcoin-script-optional-track';
const ETHIOPIC_FONT_DIRECTORY = path.join(
  process.cwd(),
  'node_modules',
  '@fontsource',
  'noto-sans-ethiopic',
  'files'
);
const GREAT_VIBES_FONT_DIRECTORY = path.join(
  process.cwd(),
  'node_modules',
  '@fontsource',
  'great-vibes',
  'files'
);
const GEEZABLE_FONT_PATH = path.join(process.cwd(), 'public', 'fonts', 'GeezAble.ttf');

type RequirementProgress = {
  completedChapters: number;
  totalChapters: number;
  completedAssignments: number;
  totalAssignments: number;
  examPassed: boolean;
  attendancePercent: number;
  satsEarned: number;
  cohortName: string | null;
};

type EligibilityResult = {
  eligible: boolean;
  progress: RequirementProgress;
  missingRequirements: string[];
  cohortId: string | null;
};

type AssignmentRow = {
  id: string;
  cohort_id: string | null;
  chapter_slug: string | null;
  title: string | null;
  created_at: string | null;
  correct_answer: string | null;
  answer_type: string | null;
  search_address: string | null;
};

type AssignmentSubmission = {
  assignment_id: string;
  status: string | null;
  is_correct: boolean | null;
  graded_at: string | null;
};

export function assertCertificateServerConfig() {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!serviceRoleKey) {
    throw new Error('Certificate issuance requires SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY.');
  }
}

function getSiteUrl() {
  const rawUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.VERCEL_URL;
  if (!rawUrl) throw new Error('NEXT_PUBLIC_SITE_URL or VERCEL_URL must be configured for certificate verification links.');
  return new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`).origin;
}

export function getCertificateVerificationUrl(certificateNumber: string) {
  return `${getSiteUrl()}/verify/${certificateNumber}`;
}

function makeCertificateNumber(issuedAt: Date) {
  return `PBA-${issuedAt.getUTCFullYear()}-${randomBytes(16).toString('hex').toUpperCase()}`;
}

function safeFileName(certificateNumber: string) {
  return `${certificateNumber}.pdf`;
}

async function findStudentCohort(profile: { id: string; cohort_id: string | null }) {
  const cohortIds = new Set<string>();
  if (profile.cohort_id) cohortIds.add(profile.cohort_id);
  const { data: enrollments, error: enrollmentError } = await supabaseAdmin
    .from('cohort_enrollment')
    .select('cohort_id')
    .eq('student_id', profile.id);
  if (enrollmentError) throw new Error(`Could not verify cohort enrollment: ${enrollmentError.message}`);
  for (const enrollment of enrollments || []) {
    if (enrollment.cohort_id) cohortIds.add(enrollment.cohort_id);
  }

  for (const cohortId of cohortIds) {
    const { data: cohort, error } = await supabaseAdmin
      .from('cohorts')
      .select('id, name')
      .eq('id', cohortId)
      .maybeSingle();
    if (error) throw new Error(`Could not verify student cohort: ${error.message}`);
    if (cohort) return { id: String(cohort.id), name: String(cohort.name || '') };
  }
  return { id: null, name: null };
}

function dedupeAssignments(assignments: AssignmentRow[], submissions: AssignmentSubmission[], cohortId: string) {
  const submissionsByAssignment = new Map(submissions.map((submission) => [submission.assignment_id, submission]));
  const groups = new Map<string, AssignmentRow[]>();

  for (const assignment of assignments) {
    if (assignment.chapter_slug === OPTIONAL_ASSIGNMENT_SLUG) continue;
    const key = `${String(assignment.chapter_slug || '').trim().toLowerCase()}::${String(assignment.title || '').trim().toLowerCase()}`;
    const group = groups.get(key) || [];
    group.push(assignment);
    groups.set(key, group);
  }

  const completed = new Set<string>();
  for (const candidates of groups.values()) {
    const candidatesWithSubmissions = candidates.filter((row) => submissionsByAssignment.has(row.id));
    const selectionPool = candidatesWithSubmissions.length ? candidatesWithSubmissions : candidates;
    const assignment = selectionPool.sort((a, b) => {
      const aIsCohort = a.cohort_id === cohortId ? 1 : 0;
      const bIsCohort = b.cohort_id === cohortId ? 1 : 0;
      if (aIsCohort !== bIsCohort) return bIsCohort - aIsCohort;
      return (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0);
    })[0];
    if (!assignment) continue;

    const submission = candidates
      .map((candidate) => submissionsByAssignment.get(candidate.id))
      .find((candidate): candidate is AssignmentSubmission => !!candidate);
    if (
      submission &&
      getSubmissionPhase(assignment, submission) === 'approved' &&
      !assignmentRequiresInstructorReview(assignment)
    ) {
      completed.add(assignment.id);
      continue;
    }

    if (submission && getSubmissionPhase(assignment, submission) === 'approved') {
      completed.add(assignment.id);
    }
  }
  return { total: groups.size, completed: completed.size };
}

export async function evaluateCertificateEligibility(profileId: string): Promise<EligibilityResult> {
  assertCertificateServerConfig();
  const { data: profile, error: profileError } = await supabaseAdmin
    .from('profiles')
    .select('id, name, cohort_id')
    .eq('id', profileId)
    .maybeSingle();
  if (profileError) throw new Error(`Could not load student profile: ${profileError.message}`);
  if (!profile) throw new Error('Student profile was not found.');

  const { data: student, error: studentError } = await supabaseAdmin
    .from('students')
    .select('id')
    .eq('profile_id', profileId)
    .maybeSingle();
  if (studentError) throw new Error(`Could not verify student enrollment: ${studentError.message}`);

  const cohort = await findStudentCohort(profile);
  const missingRequirements: string[] = [];
  if (!student || !cohort.id) missingRequirements.push('Be enrolled in a valid academy cohort or programme.');

  const { data: chapterRows, error: chapterError } = await supabaseAdmin
    .from('chapter_progress')
    .select('chapter_number, is_completed')
    .eq('student_id', profileId);
  if (chapterError) throw new Error(`Could not verify chapter completion: ${chapterError.message}`);

  const completedChapters = new Set(
    (chapterRows || [])
      .filter((row) => row.is_completed === true)
      .map((row) => Number(row.chapter_number))
  );
  const requiredChapterNumbers = chaptersContent.map((chapter) => chapter.number);
  const completedRequiredChapters = requiredChapterNumbers.filter((number) => completedChapters.has(number)).length;
  if (completedRequiredChapters < requiredChapterNumbers.length) {
    missingRequirements.push(`Complete all ${requiredChapterNumbers.length} required chapters (${completedRequiredChapters}/${requiredChapterNumbers.length} complete).`);
  }

  let assignmentProgress = { total: 0, completed: 0 };
  if (cohort.id) {
    await ensureBuiltInAssignments(supabaseAdmin);
    const mandatoryBuiltIns = BUILT_IN_ASSIGNMENTS.filter(
      (assignment) => assignment.chapter_slug !== OPTIONAL_ASSIGNMENT_SLUG
    );
    const { data: builtInRows, error: builtInError } = await supabaseAdmin
      .from('assignments')
      .select('id')
      .in('id', mandatoryBuiltIns.map((assignment) => assignment.id));
    if (builtInError) throw new Error(`Could not verify mandatory academy assignments: ${builtInError.message}`);
    const existingBuiltInIds = new Set((builtInRows || []).map((row) => row.id));
    if (mandatoryBuiltIns.some((assignment) => !existingBuiltInIds.has(assignment.id))) {
      throw new Error('Mandatory academy assignments are not fully provisioned; certificate eligibility cannot be verified yet.');
    }

    let assignmentsQuery = supabaseAdmin
      .from('assignments')
      .select('id, cohort_id, chapter_slug, title, created_at, correct_answer, answer_type, search_address')
      .eq('status', 'active');
    assignmentsQuery = assignmentsQuery.or(`cohort_id.is.null,cohort_id.eq.${cohort.id}`);
    const { data: assignments, error: assignmentsError } = await assignmentsQuery;
    if (assignmentsError) throw new Error(`Could not verify required assignments: ${assignmentsError.message}`);

    const assignmentRows = (assignments || []) as AssignmentRow[];
    const { data: submissions, error: submissionsError } = await supabaseAdmin
      .from('assignment_submissions')
      .select('assignment_id, status, is_correct, graded_at')
      .eq('student_id', profileId);
    if (submissionsError) throw new Error(`Could not verify assignment submissions: ${submissionsError.message}`);
    assignmentProgress = dedupeAssignments(assignmentRows, (submissions || []) as AssignmentSubmission[], cohort.id);
  }
  if (assignmentProgress.completed < assignmentProgress.total) {
    missingRequirements.push(`Complete all mandatory assignments (${assignmentProgress.completed}/${assignmentProgress.total} approved).`);
  }

  let attendancePercent = 0;
  if (cohort.id) {
    const [{ data: cohortSessions, error: sessionsError }, { data: liveEvents, error: eventsError }] = await Promise.all([
      supabaseAdmin.from('cohort_sessions').select('id').eq('cohort_id', cohort.id),
      supabaseAdmin.from('events').select('id').eq('cohort_id', cohort.id).eq('type', 'live-class'),
    ]);
    if (sessionsError) throw new Error(`Could not verify cohort attendance requirements: ${sessionsError.message}`);
    if (eventsError) throw new Error(`Could not verify cohort live sessions: ${eventsError.message}`);

    const sessionIds = new Set((cohortSessions || []).map((session) => session.id));
    const eventIds = new Set((liveEvents || []).map((event) => event.id));
    const eligibleSessionIds = new Set<string>([...sessionIds, ...eventIds]);
    const denominator = sessionIds.size > 0 ? sessionIds.size : eventIds.size;
    if (denominator > 0) {
      const { data: attendanceRecords, error: attendanceError } = await supabaseAdmin
        .from('attendance')
        .select('event_id')
        .eq('student_id', profileId);
      if (attendanceError) throw new Error(`Could not verify student attendance: ${attendanceError.message}`);
      const attended = new Set(
        (attendanceRecords || [])
          .map((record) => record.event_id)
          .filter((eventId): eventId is string => !!eventId && eligibleSessionIds.has(eventId))
      );
      attendancePercent = Math.round((attended.size / denominator) * 100);
    }
  }
  if (attendancePercent < 80) {
    missingRequirements.push(`Attend at least 80% of cohort sessions (${attendancePercent}% recorded).`);
  }

  const { data: satsRewards, error: satsError } = await supabaseAdmin
    .from('sats_rewards')
    .select('amount_paid')
    .eq('student_id', profileId);
  if (satsError) throw new Error(`Could not verify student reward totals: ${satsError.message}`);
  const satsEarned = (satsRewards || []).reduce((total, reward) => total + Number(reward.amount_paid || 0), 0);
  if (satsEarned < 500) missingRequirements.push(`Earn at least 500 sats (${satsEarned}/500 earned).`);

  const { data: examResult, error: examError } = await supabaseAdmin
    .from('exam_results')
    .select('score, total_questions')
    .eq('student_id', profileId)
    .maybeSingle();
  if (examError) throw new Error(`Could not verify final assessment: ${examError.message}`);
  const examPassed = !!(
    examResult &&
    Number(examResult.total_questions) > 0 &&
    Number(examResult.score) >= Math.ceil(Number(examResult.total_questions) * 0.7)
  );
  if (!examPassed) missingRequirements.push('Pass the final exam with at least 70%.');

  return {
    eligible: missingRequirements.length === 0,
    progress: {
      completedChapters: completedRequiredChapters,
      totalChapters: requiredChapterNumbers.length,
      completedAssignments: assignmentProgress.completed,
      totalAssignments: assignmentProgress.total,
      examPassed,
      attendancePercent,
      satsEarned,
      cohortName: cohort.name,
    },
    missingRequirements,
    cohortId: cohort.id,
  };
}

async function createCertificatePdf(input: {
  studentName: string;
  cohortName: string | null;
  certificateNumber: string;
  issuedAt: Date;
  verificationUrl: string;
}) {
  const document = await PDFDocument.create();
  document.registerFontkit(fontkit);
  const page = document.addPage([841.89, 595.28]);
  const regular = await document.embedFont(StandardFonts.TimesRoman);
  const bold = await document.embedFont(StandardFonts.TimesRomanBold);
  const fontFiles = await Promise.all([
    'noto-sans-ethiopic-ethiopic-400-normal.woff2',
    'noto-sans-ethiopic-latin-400-normal.woff2',
    'noto-sans-ethiopic-latin-ext-400-normal.woff2',
    'noto-sans-ethiopic-ethiopic-700-normal.woff2',
    'noto-sans-ethiopic-latin-700-normal.woff2',
    'noto-sans-ethiopic-latin-ext-700-normal.woff2',
  ].map((fileName) => readFile(path.join(ETHIOPIC_FONT_DIRECTORY, fileName))));
  const [greatVibesBytes, greatVibesExtBytes] = await Promise.all([
    readFile(path.join(GREAT_VIBES_FONT_DIRECTORY, 'great-vibes-latin-400-normal.woff2')),
    readFile(path.join(GREAT_VIBES_FONT_DIRECTORY, 'great-vibes-latin-ext-400-normal.woff2')),
  ]);
  const geezAbleBytes = await readFile(GEEZABLE_FONT_PATH);
  const unicodeFonts = await Promise.all(fontFiles.map((bytes) => document.embedFont(bytes, { subset: true })));
  const [ethiopicRegular, latinRegular, latinExtRegular, ethiopicBold, latinBold, latinExtBold] = unicodeFonts;
  const [scriptFont, scriptExtFont] = await Promise.all([
    document.embedFont(greatVibesBytes, { subset: true }),
    document.embedFont(greatVibesExtBytes, { subset: true }),
  ]);
  const geezAbleFont = await document.embedFont(geezAbleBytes, { subset: true });
  const { width, height } = page.getSize();
  const navy = rgb(8 / 255, 18 / 255, 38 / 255);
  const gold = rgb(0.88, 0.63, 0.18);
  const brightGold = rgb(1, 0.79, 0.36);
  const paleGold = rgb(1, 0.88, 0.56);
  const ink = rgb(0.96, 0.91, 0.78);
  const muted = rgb(0.75, 0.70, 0.57);
  const segmentText = (text: string, fonts: PDFFont[]) => {
    const fontChoices = fonts.map((candidate) => ({
      font: candidate,
      characters: new Set(candidate.getCharacterSet()),
    }));
    const segments: Array<{ text: string; font: PDFFont }> = [];
    for (const character of Array.from(text)) {
      const codePoint = character.codePointAt(0)!;
      const selected = fontChoices.find((choice) => choice.characters.has(codePoint));
      if (!selected) throw new Error(`Certificate font does not support recipient character U+${codePoint.toString(16).toUpperCase()}.`);
      const previous = segments[segments.length - 1];
      if (previous?.font === selected.font) previous.text += character;
      else segments.push({ text: character, font: selected.font });
    }
    return segments;
  };
  const getTextSegments = (text: string, font: PDFFont) => {
    const fallbacks = font === bold
      ? [geezAbleFont, ethiopicBold, latinExtBold, latinBold]
      : [geezAbleFont, ethiopicRegular, latinExtRegular, latinRegular];
    return segmentText(text, [font, ...fallbacks]);
  };
  const getNameSegments = (text: string) =>
    segmentText(text, [scriptFont, scriptExtFont, geezAbleFont, ethiopicBold, latinExtBold, latinBold, bold]);
  const centerSegments = (
    segments: Array<{ text: string; font: PDFFont }>,
    y: number,
    size: number,
    color: typeof ink
  ) => {
    const textWidth = segments.reduce((sum, segment) => sum + segment.font.widthOfTextAtSize(segment.text, size), 0);
    let x = (width - textWidth) / 2;
    for (const segment of segments) {
      page.drawText(segment.text, { x, y, size, font: segment.font, color });
      x += segment.font.widthOfTextAtSize(segment.text, size);
    }
  };
  const centerText = (text: string, y: number, font: PDFFont, size: number, color = ink) => {
    centerSegments(getTextSegments(text, font), y, size, color);
  };

  const polygonPath = (points: Array<{ x: number; y: number }>) =>
    `${points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')} Z`;
  const sealPath = (outerRadius: number, innerRadius: number) => {
    const points = Array.from({ length: 96 }, (_, index) => {
      const angle = (index * Math.PI * 2) / 96;
      const pointRadius = index % 2 === 0 ? outerRadius : innerRadius;
      return { x: Math.cos(angle) * pointRadius, y: Math.sin(angle) * pointRadius };
    });
    return polygonPath(points);
  };

  page.drawRectangle({ x: 0, y: 0, width, height, color: navy });
  page.drawRectangle({
    x: 20,
    y: 20,
    width: width - 40,
    height: height - 40,
    borderWidth: 1.4,
    borderColor: gold,
    borderOpacity: 0.85,
  });
  page.drawRectangle({
    x: 29,
    y: 29,
    width: width - 58,
    height: height - 58,
    borderWidth: 0.5,
    borderColor: paleGold,
    borderOpacity: 0.35,
  });

  page.drawSvgPath(
    'M 0 0 C 140 86 256 92 390 62 C 546 27 699 -1 842 74 L 842 92 C 700 35 556 62 401 90 C 255 117 125 116 0 27 Z',
    { x: 0, y: height, color: gold, opacity: 0.95 }
  );
  page.drawSvgPath(
    'M 18 112 C 148 164 260 150 394 120 C 543 88 686 57 824 112 L 824 122 C 688 77 552 109 404 140 C 268 169 144 178 18 122 Z',
    { x: 0, y: height, color: brightGold, opacity: 0.92 }
  );

  const medalX = 143;
  const medalY = 274;
  page.drawLine({
    start: { x: medalX - 24, y: height - 132 },
    end: { x: medalX - 24, y: medalY + 68 },
    thickness: 1.7,
    color: gold,
  });
  page.drawLine({
    start: { x: medalX + 22, y: height - 132 },
    end: { x: medalX + 22, y: medalY + 68 },
    thickness: 1.7,
    color: gold,
  });
  page.drawSvgPath('M 0 0 L 23 0 L 23 104 L 11.5 87 L 0 104 Z', {
    x: medalX - 34,
    y: medalY - 55,
    color: gold,
  });
  page.drawSvgPath('M 0 0 L 23 0 L 23 104 L 11.5 87 L 0 104 Z', {
    x: medalX + 11,
    y: medalY - 55,
    color: brightGold,
  });
  page.drawCircle({
    x: medalX + 2,
    y: medalY - 3,
    size: 78,
    color: rgb(0.015, 0.025, 0.045),
  });
  page.drawSvgPath(sealPath(78, 71), {
    x: medalX,
    y: medalY,
    color: brightGold,
    borderColor: gold,
    borderWidth: 2,
  });
  page.drawCircle({
    x: medalX,
    y: medalY,
    size: 60,
    color: paleGold,
    borderColor: gold,
    borderWidth: 2,
  });
  page.drawCircle({
    x: medalX,
    y: medalY,
    size: 53,
    borderColor: rgb(0.45, 0.32, 0.11),
    borderWidth: 0.9,
  });
  const logo = await readFile(path.join(process.cwd(), 'public', 'images', 'pba-certificate-logo.png'));
  const logoImage = await document.embedPng(logo);
  const logoDims = logoImage.scale(0.07);
  page.drawImage(logoImage, {
    x: medalX - logoDims.width / 2,
    y: medalY - logoDims.height / 2,
    width: logoDims.width,
    height: logoDims.height,
  });

  const textCenter = 548;
  const centerCertificateText = (text: string, y: number, font: PDFFont, size: number, color = ink) => {
    const segments = getTextSegments(text, font);
    const totalWidth = segments.reduce((sum, segment) => sum + segment.font.widthOfTextAtSize(segment.text, size), 0);
    let x = textCenter - totalWidth / 2;
    for (const segment of segments) {
      page.drawText(segment.text, { x, y, size, font: segment.font, color });
      x += segment.font.widthOfTextAtSize(segment.text, size);
    }
  };

  const academyName = getTextSegments('PAN-AFRICAN BITCOIN', bold);
  const tigrignaAcademyName = getTextSegments('ኣካዳሚ', bold);
  const academyNameSize = 12;
  const tigrignaNameSize = 18;
  const academyNameGap = 8;
  const academyNameWidth = academyName.reduce(
    (sum, segment) => sum + segment.font.widthOfTextAtSize(segment.text, academyNameSize),
    0
  );
  const tigrignaNameWidth = tigrignaAcademyName.reduce(
    (sum, segment) => sum + segment.font.widthOfTextAtSize(segment.text, tigrignaNameSize),
    0
  );
  let academyNameX = textCenter - (academyNameWidth + academyNameGap + tigrignaNameWidth) / 2;
  for (const segment of academyName) {
    page.drawText(segment.text, { x: academyNameX, y: height - 211, size: academyNameSize, font: segment.font, color: brightGold });
    academyNameX += segment.font.widthOfTextAtSize(segment.text, academyNameSize);
  }
  academyNameX += academyNameGap;
  const tigrignaNameX = academyNameX;
  for (const segment of tigrignaAcademyName) {
    page.drawText(segment.text, { x: academyNameX, y: height - 211, size: tigrignaNameSize, font: segment.font, color: brightGold });
    academyNameX += segment.font.widthOfTextAtSize(segment.text, tigrignaNameSize);
  }
  page.drawLine({
    start: { x: tigrignaNameX - 1, y: height - 217 },
    end: { x: academyNameX + 1, y: height - 217 },
    thickness: 0.7,
    color: gold,
  });
  centerCertificateText('Certificate of Completion', height - 245, bold, 22, paleGold);
  centerCertificateText('This certificate is proudly presented to', height - 279, regular, 14, muted);

  const name = input.studentName.trim() || 'Student';
  const nameSegments = getNameSegments(name);
  let nameSize = 45;
  while (
    nameSize > 30 &&
    nameSegments.reduce((sum, segment) => sum + segment.font.widthOfTextAtSize(segment.text, nameSize), 0) > 440
  ) {
    nameSize -= 2;
  }
  centerSegments(nameSegments, height - 332, nameSize, brightGold);
  page.drawLine({
    start: { x: 397, y: height - 344 },
    end: { x: 699, y: height - 344 },
    thickness: 0.8,
    color: gold,
  });
  centerCertificateText('for successfully completing the', height - 371, regular, 14, muted);
  centerCertificateText(PROGRAMME_NAME, height - 399, bold, 18, paleGold);

  if (input.cohortName) {
    centerCertificateText(`Cohort: ${input.cohortName}`, height - 426, regular, 12, muted);
  }
  const date = input.issuedAt.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  centerCertificateText(`Completed and issued on ${date}`, height - 450, regular, 12, muted);

  const qr = await QRCode.toBuffer(input.verificationUrl, {
    width: 240,
    margin: 1,
    errorCorrectionLevel: 'H',
  });
  const qrImage = await document.embedPng(qr);
  const qrX = width - 119;
  page.drawRectangle({
    x: qrX - 5,
    y: 47,
    width: 76,
    height: 76,
    color: paleGold,
  });
  page.drawImage(qrImage, { x: qrX, y: 52, width: 66, height: 66 });
  const scanLabel = 'SCAN TO VERIFY';
  page.drawText(scanLabel, {
    x: qrX + 33 - bold.widthOfTextAtSize(scanLabel, 7) / 2,
    y: 37,
    size: 7,
    font: bold,
    color: brightGold,
  });

  page.drawLine({
    start: { x: 326, y: 93 },
    end: { x: 427, y: 93 },
    thickness: 0.8,
    color: gold,
  });
  page.drawText('Date issued', {
    x: 354,
    y: 76,
    size: 10,
    font: regular,
    color: paleGold,
  });
  page.drawLine({
    start: { x: 470, y: 93 },
    end: { x: 660, y: 93 },
    thickness: 0.8,
    color: gold,
  });
  const signatureLabel = 'Authorized academy representative';
  page.drawText(input.certificateNumber, {
    x: 48,
    y: 48,
    size: 8,
    font: bold,
    color: muted,
  });
  page.drawText(signatureLabel, {
    x: 490,
    y: 76,
    size: 9,
    font: regular,
    color: paleGold,
  });
  const motto = 'Education | Clarity | Sovereignty';
  page.drawText(motto, {
    x: textCenter - regular.widthOfTextAtSize(motto, 9) / 2,
    y: 43,
    size: 9,
    font: regular,
    color: muted,
  });

  return Buffer.from(await document.save());
}

export async function issueCertificateIfEligible(profileId: string, confirmedStudentName?: string) {
  assertCertificateServerConfig();
  const eligibility = await evaluateCertificateEligibility(profileId);
  const { data: profile, error: profileError } = await supabaseAdmin
    .from('profiles')
    .select('id, name')
    .eq('id', profileId)
    .single();
  if (profileError || !profile) throw new Error(`Could not load certificate recipient: ${profileError?.message || 'profile missing'}`);

  let existingQuery = supabaseAdmin
    .from('certificates')
    .select('*')
    .eq('user_id', profileId)
    .eq('programme_name', PROGRAMME_NAME)
    .eq('status', 'valid')
    .order('issued_at', { ascending: false })
    .limit(1);
  if (eligibility.cohortId) existingQuery = existingQuery.eq('cohort_id', eligibility.cohortId);
  const { data: existingRows, error: existingError } = await existingQuery;
  if (existingError) throw new Error(`Could not check for existing certificate: ${existingError.message}`);
  const existing = existingRows?.[0] ?? null;
  if (existing) return { eligibility, certificate: existing, alreadyIssued: true };
  const studentName = confirmedStudentName?.trim();
  if (!eligibility.eligible || !eligibility.cohortId || !studentName) {
    return { eligibility, certificate: null, alreadyIssued: false };
  }

  const issuedAt = new Date();
  const certificateNumber = makeCertificateNumber(issuedAt);
  const verificationUrl = getCertificateVerificationUrl(certificateNumber);
  const pdfBytes = await createCertificatePdf({
    studentName,
    cohortName: eligibility.progress.cohortName,
    certificateNumber,
    issuedAt,
    verificationUrl,
  });
  if (pdfBytes.byteLength > CERTIFICATE_LIMIT_BYTES) {
    throw new Error('Generated certificate exceeds the configured storage limit.');
  }
  const certificateHash = createHash('sha256').update(pdfBytes).digest('hex');
  const pdfPath = `pdf/${safeFileName(certificateNumber)}`;

  const { error: uploadError } = await supabaseAdmin.storage
    .from(CERTIFICATE_BUCKET)
    .upload(pdfPath, pdfBytes, { contentType: 'application/pdf', upsert: false });
  if (uploadError) throw new Error(`Could not save certificate PDF: ${uploadError.message}`);

  const { data: certificate, error: insertError } = await supabaseAdmin
    .from('certificates')
    .insert({
      user_id: profileId,
      cohort_id: eligibility.cohortId,
      cohort_name: eligibility.progress.cohortName,
      certificate_number: certificateNumber,
      student_name: studentName,
      programme_name: PROGRAMME_NAME,
      issued_at: issuedAt.toISOString(),
      pdf_path: pdfPath,
      certificate_hash: certificateHash,
      hash_algorithm: 'SHA-256',
      verification_status: 'pending',
      status: 'valid',
    })
    .select('*')
    .single();

  if (insertError || !certificate) {
    await supabaseAdmin.storage.from(CERTIFICATE_BUCKET).remove([pdfPath]);
    if (insertError?.code === '23505') {
      const { data: racedCertificate, error: raceError } = await supabaseAdmin
        .from('certificates')
        .select('*')
        .eq('user_id', profileId)
        .eq('programme_name', PROGRAMME_NAME)
        .eq('cohort_id', eligibility.cohortId)
        .eq('status', 'valid')
        .maybeSingle();
      if (raceError) throw new Error(`Certificate issuance raced with another request: ${raceError.message}`);
      if (racedCertificate) return { eligibility, certificate: racedCertificate, alreadyIssued: true };
    }
    throw new Error(`Could not save certificate record: ${insertError?.message || 'no record returned'}`);
  }

  return { eligibility, certificate, alreadyIssued: false };
}

export async function createCertificateDownloadUrl(pdfPath: string) {
  assertCertificateServerConfig();
  const { data, error } = await supabaseAdmin.storage
    .from(CERTIFICATE_BUCKET)
    .createSignedUrl(pdfPath, 30 * 60);
  if (error || !data?.signedUrl) throw new Error(`Could not create certificate download link: ${error?.message || 'no link returned'}`);
  return data.signedUrl;
}

export async function createOtsProofDownloadUrl(proofPath: string) {
  assertCertificateServerConfig();
  const { data, error } = await supabaseAdmin.storage
    .from(CERTIFICATE_BUCKET)
    .createSignedUrl(proofPath, 30 * 60);
  if (error || !data?.signedUrl) throw new Error(`Could not create timestamp proof link: ${error?.message || 'no link returned'}`);
  return data.signedUrl;
}

export const certificateConstants = {
  bucket: CERTIFICATE_BUCKET,
  programmeName: PROGRAMME_NAME,
};
