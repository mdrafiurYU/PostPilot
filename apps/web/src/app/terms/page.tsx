import type { Metadata } from 'next'
import { LegalContactLink, LegalPageShell, LegalSection } from '@/components/marketing/LegalPageShell'

export const metadata: Metadata = {
  title: 'Terms of Service | PostPilot',
  description: 'Terms and conditions for using PostPilot.',
}

export default function TermsOfServicePage() {
  return (
    <LegalPageShell title="Terms of Service" lastUpdated="December 31, 2026">
      <LegalSection title="Acceptance of these Terms">
        <p>
          These Terms of Service (&ldquo;Terms&rdquo;) govern your access to and use of the PostPilot
          website and web application (the &ldquo;Service&rdquo;), operated by PostPilot
          (&ldquo;PostPilot&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;, or &ldquo;our&rdquo;). By
          creating an account, accessing, or using the Service, you agree to these Terms and our
          Privacy Policy. If you do not agree, you may not use the Service.
        </p>
      </LegalSection>

      <LegalSection title="Eligibility">
        <p>
          You must be at least 13 years old, or the minimum age required for consent to digital
          services in your jurisdiction, and legally able to enter into these Terms. If you use the
          Service on behalf of a business or other organization, you represent that you have
          authority to bind that organization to these Terms.
        </p>
      </LegalSection>

      <LegalSection title="Accounts and security">
        <p>
          You are responsible for providing accurate account information, maintaining the
          confidentiality of your login credentials, and all activity that occurs under your account.
          You agree to notify us promptly if you suspect unauthorized access. We may suspend or
          terminate accounts used in violation of these Terms or for security reasons.
        </p>
      </LegalSection>

      <LegalSection title="The Service">
        <p>
          PostPilot is an AI-assisted content workspace that helps you upload media, generate
          adaptations and captions, schedule and publish posts to connected social platforms, and
          review performance analytics. Some features rely on automated processing and third-party
          services, and results may vary based on your content, settings, and platform limitations.
        </p>
        <p>
          We may modify, add, or remove features from time to time. We do not guarantee that the
          Service will always be available, uninterrupted, secure, or error-free.
        </p>
      </LegalSection>

      <LegalSection title="Your content and permissions">
        <p>
          You retain ownership of the content you upload or create through the Service
          (&ldquo;Your Content&rdquo;). You grant PostPilot a worldwide, non-exclusive, royalty-free
          license to host, store, copy, process, analyze, adapt, and display Your Content solely as
          necessary to provide the Service and take actions you request, such as generating
          adaptations, scheduling posts, publishing to connected platforms, and producing analytics.
          This license ends when Your Content is deleted from the Service, except for limited backup
          or legal-retention copies.
        </p>
        <p>
          You represent and warrant that you own or have all necessary rights and permissions to
          upload Your Content and to authorize its use, processing, and publication through the
          Service, including any rights in music, images, likenesses, trademarks, and other
          third-party material. You are solely responsible for Your Content and for ensuring it
          complies with applicable law and the rules of any connected platform.
        </p>
      </LegalSection>

      <LegalSection title="AI-generated content">
        <p>
          The Service uses automated and AI-assisted tools to generate captions, clips, hashtags,
          schedules, targeting suggestions, and insights. AI-generated output may be inaccurate,
          incomplete, or similar to content generated for others, and we do not guarantee its
          accuracy, originality, or fitness for a particular purpose. You are responsible for
          reviewing, editing, and approving content before publishing and for complying with any
          platform or legal disclosure requirements applicable to AI-generated content.
        </p>
      </LegalSection>

      <LegalSection title="Acceptable use">
        <p>You agree not to:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Use the Service in violation of any applicable law or regulation.</li>
          <li>
            Upload or publish content that infringes intellectual-property, privacy, publicity, or
            other rights, or that is unlawful, harmful, harassing, hateful, deceptive, malicious, or
            sexually exploitative.
          </li>
          <li>
            Violate the terms, policies, or technical restrictions of any connected third-party
            platform, including TikTok, Meta (Instagram and Facebook), Google (YouTube), or LinkedIn.
          </li>
          <li>
            Send spam, engage in unauthorized advertising, impersonate another person or entity, or
            misrepresent your affiliation with any person or organization.
          </li>
          <li>
            Introduce malware, attempt to gain unauthorized access to the Service or other accounts,
            reverse engineer or bypass security or usage limits, or interfere with the Service&apos;s
            operation.
          </li>
          <li>
            Use automated means to scrape or access the Service except as expressly permitted, or resell
            or sublicense access without our written permission.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Third-party platforms and integrations">
        <p>
          The Service lets you connect third-party social media accounts and publish content to them.
          Your use of those platforms is governed by their own terms and policies, and you authorize
          us to access and use your accounts as needed to perform actions you request. We do not
          control third-party platforms and are not responsible for their availability, decisions,
          content moderation, policy changes, or actions, including removal of posts or suspension of
          accounts. Publishing may fail or be delayed due to platform outages, API changes, rate
          limits, or review processes, and we do not guarantee that any post will be published,
          remain available, or achieve a particular result.
        </p>
        <p>
          You can disconnect a connected account at any time from the Channels page, which will stop
          future publishing through the Service and delete the stored credentials for that channel.
        </p>
      </LegalSection>

      <LegalSection title="Fees">
        <p>
          The Service is currently offered without charge unless pricing is separately presented to
          you. We may introduce paid features in the future and will clearly disclose any applicable
          fees before charging you. You are responsible for any third-party costs associated with
          your connected platforms or internet access.
        </p>
      </LegalSection>

      <LegalSection title="Privacy">
        <p>
          Our Privacy Policy explains how we collect, use, and protect personal information. By using
          the Service, you acknowledge our Privacy Policy, which is part of these Terms.
        </p>
      </LegalSection>

      <LegalSection title="Intellectual property">
        <p>
          We and our licensors retain all rights, title, and interest in the Service, including its
          software, design, text, graphics, logos, and other content (excluding Your Content). These
          Terms do not grant you any right to use our trademarks, logos, or branding without our prior
          written consent. If you provide suggestions or feedback, you grant us a non-exclusive,
          perpetual, royalty-free license to use it to improve the Service.
        </p>
      </LegalSection>

      <LegalSection title="Disclaimers">
        <p>
          THE SERVICE IS PROVIDED &ldquo;AS IS&rdquo; AND &ldquo;AS AVAILABLE&rdquo; WITHOUT
          WARRANTIES OF ANY KIND, WHETHER EXPRESS, IMPLIED, OR STATUTORY, INCLUDING WARRANTIES OF
          MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE, NON-INFRINGEMENT, ACCURACY, AND
          UNINTERRUPTED OR ERROR-FREE OPERATION. TO THE MAXIMUM EXTENT PERMITTED BY LAW, WE DISCLAIM
          ALL LIABILITY FOR THE LOSS OF, OR FAILURE TO STORE, ANY CONTENT OR DATA.
        </p>
      </LegalSection>

      <LegalSection title="Limitation of liability">
        <p>
          TO THE MAXIMUM EXTENT PERMITTED BY LAW, POSTPILOT AND ITS AFFILIATES, OFFICERS, DIRECTORS,
          EMPLOYEES, AND AGENTS WILL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL,
          CONSEQUENTIAL, OR PUNITIVE DAMAGES, OR FOR ANY LOSS OF PROFITS, REVENUE, DATA, GOODWILL, OR
          BUSINESS OPPORTUNITY, ARISING OUT OF OR RELATED TO YOUR USE OF THE SERVICE. OUR TOTAL
          LIABILITY FOR ANY CLAIM ARISING OUT OF OR RELATING TO THESE TERMS OR THE SERVICE WILL NOT
          EXCEED THE GREATER OF (A) THE AMOUNT YOU PAID US FOR THE SERVICE IN THE TWELVE MONTHS BEFORE
          THE EVENT GIVING RISE TO THE CLAIM, OR (B) ONE HUNDRED U.S. DOLLARS (USD $100). SOME
          JURISDICTIONS DO NOT ALLOW CERTAIN LIMITATIONS, SO SOME OF THE ABOVE MAY NOT APPLY TO YOU.
        </p>
      </LegalSection>

      <LegalSection title="Indemnification">
        <p>
          You agree to defend, indemnify, and hold harmless PostPilot and its affiliates, officers,
          directors, employees, and agents from and against any claims, liabilities, damages, losses,
          and expenses (including reasonable legal fees) arising out of or related to Your Content,
          your use of the Service, or your violation of these Terms or applicable law.
        </p>
      </LegalSection>

      <LegalSection title="Termination">
        <p>
          You may stop using the Service at any time and may delete your account in Settings. We may
          suspend or terminate your access if you materially violate these Terms, if required by law,
          or if necessary to protect the Service, our users, or third parties. Upon termination, your
          right to use the Service ends, and we may delete your content and account data in
          accordance with our Privacy Policy. Sections that by their nature should survive termination
          will survive.
        </p>
      </LegalSection>

      <LegalSection title="Changes to these Terms">
        <p>
          We may update these Terms from time to time. When we do, we will revise the &ldquo;Last
          updated&rdquo; date above. If changes are material, we will provide reasonable notice, such
          as by email or a prominent notice in the Service. Continued use of the Service after updated
          Terms take effect means you accept the updated Terms.
        </p>
      </LegalSection>

      <LegalSection title="Governing law and disputes">
        <p>
          These Terms are governed by the laws of the State of California, United States, without
          regard to its conflict-of-laws rules. You and PostPilot agree to submit to the exclusive
          jurisdiction of the state and federal courts located in California for any dispute arising
          out of or relating to these Terms or the Service, except where applicable law provides
          otherwise.
        </p>
      </LegalSection>

      <LegalSection title="General">
        <p>
          These Terms and our Privacy Policy constitute the entire agreement between you and PostPilot
          regarding the Service. If any provision is found unenforceable, the remaining provisions
          will remain in full force. Our failure to enforce a provision is not a waiver. You may not
          assign these Terms without our consent; we may assign them in connection with a merger,
          acquisition, or sale of assets. We are not responsible for delays or failures caused by
          events beyond our reasonable control.
        </p>
      </LegalSection>

      <LegalSection title="Contact us">
        <p>
          If you have questions about these Terms, please contact us through <LegalContactLink />.
        </p>
      </LegalSection>
    </LegalPageShell>
  )
}
