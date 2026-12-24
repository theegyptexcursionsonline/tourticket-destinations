// app/careers/page.tsx
import { pageWords } from '@/lib/seo/pageWords';
import React from "react";
import { Metadata } from "next";
import CareersClientPage from "./CareersClientPage";
import OrganizationSchema from "@/components/schema/OrganizationSchema";
import WebSiteSchema from "@/components/schema/WebSiteSchema";
import dbConnect from "@/lib/dbConnect";
import Job from "@/lib/models/Job";
type JobType = any;
import { getSeoAlternates } from '@/lib/seo';
import { getTenantFromRequest, getTenantPublicConfig } from "@/lib/tenant";

// Force dynamic rendering to avoid build-time DB connection issues
export const dynamic = 'force-dynamic';

// Generate dynamic metadata based on tenant
export async function generateMetadata(): Promise<Metadata> {
  try {
    const tenantId = await getTenantFromRequest();
    const tenant = await getTenantPublicConfig(tenantId);
    
    if (tenant) {
      const words = await pageWords('careers', tenant.name);
      return {
        title: words.title,
        description: words.description,
        openGraph: {
          title: words.shareTitle,
          description: words.description,
          type: 'website',
          siteName: tenant.name,
          images: [tenant.seo.ogImage],
        },
        alternates: getSeoAlternates('/careers'),
      };
    }
  } catch (error) {
    console.error('Error generating careers page metadata:', error);
  }
  
  return {
    title: 'Careers - Join Our Team',
    description: 'Explore exciting career opportunities. Join our team and help create unforgettable travel experiences.',
  };
}

async function getJobs(): Promise<JobType[]> {
    try {
        await dbConnect();
        const jobs = await Job.find({ isActive: true }).sort({ createdAt: -1 }).lean();
        return JSON.parse(JSON.stringify(jobs));
    } catch (error) {
        console.error("Failed to fetch job openings:", error);
        return [];
    }
}

export default async function CareersPage() {
    const jobOpenings = await getJobs();
    return (
        <>
            <OrganizationSchema />
            <WebSiteSchema pageName="Careers" />
            <CareersClientPage jobOpenings={jobOpenings} />
        </>
    );
}