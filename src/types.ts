export interface Social { label: string; url: string }
export interface Stat { display: string; label: string }
export interface OltreVideo { id: string; url: string; title?: string; views?: string; note?: string }
export interface Reel {
  id: string;
  title: string;
  client: string;
  description: string;
  role: string;
  techniques: string[];
  software: string[];
  date: string;
  src: string;
  preview?: string;
  poster?: string;
}
export interface Experience { role: string; org: string; period: string; bullets: string[] }
export interface Education { degree: string; school: string; note: string }
export interface Cv { url: string; filename: string; updatedAt: string }

export interface Content {
  profile: {
    name: string;
    title: string;
    intro: string;
    summary: string;
    email: string;
    social: Social[];
  };
  cv: Cv | null;
  oltre: {
    title: string;
    subtitle: string;
    role: string;
    period: string;
    channelUrl: string;
    stats: Stat[];
    reportedViews: string;
    videos: OltreVideo[];
    contribution: string[];
    disclaimer: string;
  };
  caseStudy: {
    eyebrow: string;
    title: string;
    client: string;
    project: string;
    summary: string;
    brief: string;
    contribution: string[];
    highlights: string[];
    src: string;
    poster: string;
  };
  reels: Reel[];
  about: string[];
  experience: Experience[];
  expertise: string[];
  software: string[];
  education: Education[];
}
