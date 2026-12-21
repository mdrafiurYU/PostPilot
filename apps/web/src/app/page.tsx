"use client";

import { motion } from "framer-motion";
import { Sparkles } from "lucide-react";
import { HeroPreview } from "@/components/marketing/HeroPreview";

export default function Home() {
  return (
    <main className="min-h-screen bg-[#0A051A] text-white overflow-hidden font-sans selection:bg-purple-500/30">
      
      {/* Background ambient light effects */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-[600px] bg-gradient-to-b from-purple-600/20 to-transparent blur-3xl -z-10 pointer-events-none" />
      <div className="absolute top-[20%] -left-[10%] w-[500px] h-[500px] rounded-full bg-cyan-500/10 blur-[100px] -z-10 pointer-events-none" />
      <div className="absolute bottom-[10%] -right-[10%] w-[600px] h-[600px] rounded-full bg-purple-700/10 blur-[100px] -z-10 pointer-events-none" />

      {/* Navigation */}
      <nav className="container mx-auto px-6 py-6 flex items-center justify-between relative z-10">
        <div className="flex items-center gap-2">
          <Sparkles className="w-6 h-6 text-cyan-400" />
          <span className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-white/70">
            PostPilot
          </span>
        </div>
        
        <div className="hidden md:flex items-center gap-8 text-sm text-gray-300 font-medium">
          <a href="#features" className="hover:text-white transition-colors">Features</a>
          <a href="#how-it-works" className="hover:text-white transition-colors">How it works</a>
        </div>

        <div className="flex items-center gap-4">
          <a href="/login" className="text-sm font-medium text-gray-300 hover:text-white transition-colors">
            Login
          </a>
          <a href="/signup" className="px-5 py-2.5 rounded-full text-sm font-medium bg-white/10 border border-white/20 hover:bg-white/20 transition-all backdrop-blur-md">
            Get Started
          </a>
        </div>
      </nav>

      <div className="container mx-auto px-6 pt-20 pb-32">
        <div className="grid lg:grid-cols-2 gap-16 items-center">
          
          {/* Hero Content */}
          <motion.div 
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            className="max-w-2xl relative z-10"
          >
            <h1 className="text-5xl sm:text-6xl lg:text-7xl font-bold leading-[1.1] tracking-tight mb-6">
              Upload Once. <br />
              <span className="bg-clip-text text-transparent bg-gradient-to-r from-cyan-400 via-purple-400 to-purple-600">
                Publish Everywhere.
              </span>
            </h1>
            
            <p className="text-lg text-gray-400 mb-10 leading-relaxed max-w-xl">
              The AI-powered Creator OS that transforms your single input into optimized content for every platform effortlessly. Save hours of editing and scheduling.
            </p>
            
            <motion.a 
              href="/signup"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className="inline-flex items-center justify-center px-8 py-4 text-base font-semibold text-white bg-gradient-to-r from-cyan-500 to-purple-600 rounded-full shadow-[0_0_30px_rgba(168,85,247,0.4)] hover:shadow-[0_0_40px_rgba(168,85,247,0.6)] transition-all"
            >
              Start Creating Now
            </motion.a>
          </motion.div>

          <HeroPreview />
        </div>
      </div>
      
      {/* Features */}
      <div id="features" className="container mx-auto px-6 pb-24 relative z-10 scroll-mt-24">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { title: 'Upload once', body: 'Drop a single video or image and let the pipeline handle the rest.' },
            { title: 'Adapt everywhere', body: 'Automatic aspect ratios, captions and formats for every platform.' },
            { title: 'Smart targeting', body: 'Hashtags, best-time-to-post and reach predictions from your data.' },
            { title: 'Schedule & analyze', body: 'Publish on time and track performance with AI insights.' },
          ].map((feature) => (
            <div key={feature.title} className="rounded-2xl border border-white/10 bg-white/5 p-6 backdrop-blur-md">
              <h3 className="mb-2 font-semibold text-white">{feature.title}</h3>
              <p className="text-sm text-gray-400 leading-relaxed">{feature.body}</p>
            </div>
          ))}
        </div>
      </div>

      {/* How it works */}
      <div id="how-it-works" className="container mx-auto px-6 pb-24 relative z-10 scroll-mt-24">
        <h2 className="mb-8 text-center text-3xl font-bold">How it works</h2>
        <div className="grid gap-6 md:grid-cols-3">
          {[
            ['1. Upload', 'Add your source media and confirm the upload.'],
            ['2. Process', 'Compression, platform adaptations, clips and captions are generated.'],
            ['3. Publish', 'Pick channels, schedule, and let PostPilot publish and track results.'],
          ].map(([title, body]) => (
            <div key={title} className="rounded-2xl border border-white/10 bg-white/5 p-6">
              <h3 className="mb-2 font-semibold text-cyan-400">{title}</h3>
              <p className="text-sm text-gray-400 leading-relaxed">{body}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Footer minimal */}
      <div className="container mx-auto px-6 py-8 border-t border-white/10 flex justify-between items-center text-xs text-gray-500 relative z-10">
        <p>© 2026 PostPilot. All rights reserved.</p>
      </div>

    </main>
  );
}
