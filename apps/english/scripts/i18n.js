'use strict';
/* ===== Internationalization (Bangla / English) ===== */
const BN = {
  'English Fluency Tracker': 'ইংরেজি ফ্লুয়েন্সি ট্র্যাকার',
  '365 Days': '৩৬৫ দিন',
  "Today's Mission": 'আজকের মিশন',
  '30 Minutes to Fluency': '৩০ মিনিটে ফ্লুয়েন্সি',
  'Read an article → Write a summary → Listen to AI critique → Speak about it out loud. Repeat daily for 365 sessions.': 'একটি আর্টিকেল পড়ুন → সারাংশ লিখুন → AI মূল্যায়ন শুনুন → বিষয়টি নিয়ে বলুন। ৩৬৫ দিন এই নিয়ম বজায় রাখুন।',
  "Start Today's Session": 'আজকের সেশন শুরু করুন',
  'Daily Flashcard Quiz': 'দৈনিক ফ্ল্যাশসার্ড কুইজ',
  'Journey Stats': 'যাত্রার সামগ্রিক তথ্য',
  'Sessions Done': 'সম্পন্ন সেশন',
  'Day Streak': 'দিনের ধারা',
  'Total Minutes': 'মোট মিনিট',
  'Level & Target Milestone': 'লেভেল ও লক্ষ্য মাইলস্টোন',
  'Journey Map': 'যাত্রার মানচিত্র',
  'Done (4 steps)': 'সম্পূর্ণ (৪টি ধাপ)',
  'In Progress': 'চলমান',
  'Missed': 'বাদ পড়েছে',
  'Streak Freeze': 'স্ট্রিক ফ্রিজ',
  'Session Details': 'সেশনের বিবরণ',
  '1. Read an article': '১. একটি আর্টিকেল পড়ুন',
  '2. Write a summary': '২. সারাংশ লিখুন',
  '3. Listen to AI read it back': '৩. AI-এর মুখে শুনুন',
  '4. Speak about the topic': '৪. বিষয়টি নিয়ে বলুন',
  'Minutes Practiced': 'অনুশীলনের মিনিট',
  'Topic': 'বিষয়',
  'Article Title / URL': 'আর্টিকেলের শিরোনাম / লিংক',
  'My Written Summary': 'আমার লেখা সারাংশ',
  'What I Said (Speaking transcript / key points)': 'আমি যা বলেছি (স্পিকিং ট্রান্সক্রিপ্ট / মূল বিষয়)',
  'AI Evaluation & Scores (1–100)': 'AI মূল্যায়ন ও স্কোর (১-১০০)',
  'Paste AI Feedback (Scores Auto-fill)': 'AI ফিডব্যাক পেস্ট করুন (স্কোর অটো-ফিল)',
  'Auto-fill Scores': 'স্কোর অটো-ফিল করুন',
  'Key Feedback & Mistakes to Remember': 'গুরুত্বপূর্ণ ফিডব্যাক ও মনে রাখার ভুলসমূহ',
  'Save Session': 'সেশন সেভ করুন',
  'Copy AI Evaluation Prompt': 'AI মূল্যায়ন প্রম্পট কপি',
  'Practice Timer': 'অনুশীলন টাইমার',
  'Start': 'শুরু',
  'Pause': 'বিরতি',
  'Reset': 'রিসেট',
  'Text-To-Speech Settings': 'টেক্সট-টু-স্পিচ সেটিংস',
  '⏹ Stop Speech': '⏹ পড়া থামান',
  'Speaking Recorder': 'স্পিকিং রেকর্ডার',
  '● Record': '● রেকর্ড করুন',
  'Spaced Quiz': 'ফ্ল্যাশকার্ড কুইজ',
  'Dictation': 'ডিক্টেশন',
  'Cloze Test': 'ক্লোজ টেস্ট',
  'Shadowing': 'শ্যাডোইং',
  'Score Trend': 'স্কোরের ধারা',
  'Skill Radar': 'স্কিল রাডার',
  'Vocabulary Notebook': 'শব্দভান্ডার নোটবুক',
  'Add Word': 'শব্দ যোগ করুন',
  'Mistake Notebook': 'ভুলের খাতা',
  'Save Mistake': 'ভুল সেভ করুন',
  'Compare My Writing Over Time': 'সময়ের সাথে লেখার তুলনা',
  'Account & Cloud Sync': 'অ্যাকাউন্ট ও ক্লাউড সিঙ্ক',
  'Sync Now': 'এখনই সিঙ্ক',
  'Sign Out': 'সাইন আউট',
  'Download Backup (.json)': 'ব্যাকআপ ডাউনলোড (.json)',
  'Copy Backup (JSON)': 'ব্যাকআপ কপি (JSON)',
  'Restore from Backup': 'ব্যাকআপ থেকে রিস্টোর',
  'Home': 'হোম',
  'Today': 'আজ',
  'Practice': 'অনুশীলন',
  'Progress': 'অগ্রগতি',
  'Library': 'লাইব্রেরি',
  'Settings': 'সেটিংস'
};

const BP = {
  'Write your own summary of the article here in English...': 'এখানে আপনার সারাংশ ইংরেজিতে লিখুন...',
  'Type or paste what you spoke about the topic...': 'যা বলেছেন তা এখানে লিখুন বা পেস্ট করুন...',
  'Word or phrase': 'শব্দ বা বাক্যাংশ',
  'Meaning in English': 'ইংরেজি অর্থ',
  'Example sentence': 'উদাহরণ বাক্য',
  'Bangla meaning (optional)': 'বাংলা অর্থ (ঐচ্ছিক)',
  'Search saved words...': 'শব্দ খুঁজুন...',
  'What I said (incorrect)': 'ভুল বাক্যটি',
  'Correct version': 'সঠিক বাক্যটি',
  'Search mistakes...': 'ভুল খুঁজুন...'
};

function applyLang() {
  const isBn = S.lang === 'bn';
  $('lg').textContent = isBn ? 'English' : 'বাংলা';
  document.querySelectorAll('[placeholder]').forEach(el => {
    if (el.dataset.origPh === undefined) el.dataset.origPh = el.placeholder;
    el.placeholder = (isBn && BP[el.dataset.origPh]) ? BP[el.dataset.origPh] : el.dataset.origPh;
  });
}

$('lg').onclick = () => {
  S.lang = S.lang === 'bn' ? 'en' : 'bn';
  persist();
  applyLang();
};
