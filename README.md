# ⚡ ForgeFit — AI-Powered Fitness & Workout Tracking Platform

[![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-5.4-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Backend_&_Auth-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![MediaPipe](https://img.shields.io/badge/Google_MediaPipe-Vision_AI-FF6F00?style=for-the-badge&logo=google&logoColor=white)](https://developers.google.com/mediapipe)
[![Framer Motion](https://img.shields.io/badge/Framer_Motion-Animations-0055FF?style=for-the-badge&logo=framer&logoColor=white)](https://www.framer.com/motion/)

**ForgeFit** is a full-stack, AI-enhanced workout management and physique tracking web application. Designed to replace generic workout logs, ForgeFit brings **computer-vision posture tracking**, **AI-driven physique analysis**, and **interactive performance analytics** together in an intuitive, glassmorphic dark interface.

---

## 🌟 Key Features

### 🤖 1. Real-Time AI Workout Coach
- Powered by **Google MediaPipe Vision** (`@mediapipe/tasks-vision`) for real-time camera-based skeletal pose estimation.
- Detects joint angles and movement trajectories in real time to monitor exercise form, prevent injuries, and accurately count repetitions.

### 📸 2. AI Physique & Progress Analytics
- Upload and archive progress photos with date-stamped visual records.
- Automated physique transformation comparisons and intelligent fitness feedback.

### 📊 3. Interactive Analytics & Performance Metrics
- Built with **Recharts** to deliver interactive data visualizations.
- Track volume progression, workout consistency streaks, body metric changes, and calculated **Body Mass Index (BMI)** over time.

### 🔐 4. Secure Authentication & User Isolation
- Complete authentication flow powered by **Supabase Auth** (Email/Password & Google OAuth).
- Multi-user isolation through PostgreSQL **Row-Level Security (RLS)** policies.
- Secure media storage via **Supabase Storage** for user avatars and high-resolution progress photos.

### 🎨 5. Modern Glassmorphic Design System
- Dark-mode aesthetic with fluid layout transitions powered by **Framer Motion**.
- Built with utility-first **Tailwind CSS** and iconography from **Lucide React**.

---

## 🛠️ Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend Framework** | React 18 + TypeScript | Component architecture with strict type safety |
| **Build Tool** | Vite 5 | Fast HMR and optimized production bundles |
| **Styling** | Tailwind CSS + PostCSS | Responsive design system & glassmorphism |
| **Animations** | Framer Motion | Smooth page transitions and micro-interactions |
| **Computer Vision** | Google MediaPipe Vision | Real-time browser-based pose estimation & tracking |
| **Charts** | Recharts | Dynamic volume, weight, and streak charts |
| **Icons** | Lucide React | Modern, lightweight iconography |
| **Backend & Database** | Supabase (PostgreSQL) | User data, workout logs, metrics, RLS |
| **Authentication** | Supabase Auth | Email/password and Google OAuth providers |
| **Cloud Storage** | Supabase Storage | Progress photos and profile avatars |
| **Routing** | React Router DOM v6 | Single-Page Application client routing |

---

## 📁 Project Architecture

```
forgefit/
├── public/                 # Static assets and icons
├── src/
│   ├── components/         # Reusable UI widgets & Dashboard layouts
│   │   └── DashboardLayout.tsx
│   ├── lib/                # Core utilities, API clients & AI helpers
│   │   ├── auth.tsx        # Authentication context & provider
│   │   ├── physiqueAi.ts   # AI analysis engine
│   │   ├── supabase.ts     # Supabase client initialization
│   │   ├── toast.tsx       # Custom notification system
│   │   └── types.ts        # Global TypeScript interfaces
│   ├── pages/              # View components & route pages
│   │   ├── AiAnalysis.tsx      # Physique comparison & AI insights
│   │   ├── AiWorkoutCoach.tsx  # MediaPipe camera pose tracker
│   │   ├── Analytics.tsx       # Interactive performance charts
│   │   ├── DashboardHome.tsx   # Central overview & daily schedule
│   │   ├── Landing.tsx         # Hero section & feature showcases
│   │   ├── Login.tsx           # Sign-in & OAuth portal
│   │   ├── Pricing.tsx         # Plan tiers & feature matrix
│   │   └── Profile.tsx         # User metrics, BMI & avatar upload
│   ├── App.tsx             # Route declarations & auth guards
│   ├── main.tsx            # React application entry point
│   └── index.css           # Tailwind directives & custom CSS
├── supabase/               # Database migrations & schemas
├── package.json            # Dependencies & build scripts
├── tailwind.config.js      # Tailwind theme configuration
├── tsconfig.json           # TypeScript compiler configuration
└── vite.config.ts          # Vite build configuration
```

---

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (version 18 or higher recommended)
- `npm` or `yarn` / `pnpm`
- A free [Supabase](https://supabase.com/) project

### 1. Clone the Repository
```bash
git clone https://github.com/tec-ritam/ForgeFit-Ritam.git
cd ForgeFit-Ritam
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Create a `.env` file in the project root:
```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

### 4. Start Development Server
```bash
npm run dev
```
Open **`http://localhost:5173`** in your browser.

### 5. Build for Production
```bash
npm run build
```
Generates an optimized production bundle inside the `dist/` directory.

---

## 👨‍💻 Author

**Ritam Bhoumik**  
- **Department**: Department of Computational Sciences, Brainware University  
- **GitHub**: [@tec-ritam](https://github.com/tec-ritam)  
- **Email**: [britam0099@gmail.com](mailto:britam0099@gmail.com)
