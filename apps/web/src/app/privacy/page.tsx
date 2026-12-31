import type { Metadata } from 'next'
import { LegalContactLink, LegalPageShell, LegalSection } from '@/components/marketing/LegalPageShell'

export const metadata: Metadata = {
  title: 'Privacy Policy | PostPilot',
  description: 'How PostPilot collects, uses, shares, and protects your information.',
}

export default function PrivacyPolicyPage() {
  return (
    <LegalPageShell title="Privacy Policy" lastUpdated="December 31, 2026">
      <LegalSection title="Overview">
        <p>
          PostPilot (&ldquo;PostPilot&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;, or
          &ldquo;our&rdquo;) provides an AI-powered creator workspace that helps you adapt, schedule,
          publish, and analyze content across social media platforms. This Privacy Policy explains
          what information we collect, how we use and share it, and the choices and rights you have.
        </p>
        <p>
          This policy applies to the PostPilot website and web application (together, the
          &ldquo;Service&rdquo;). It does not apply to third-party platforms you connect to the
          Service, which are governed by their own privacy policies. By creating an account or using
          the Service, you acknowledge the practices described in this policy. If you do not agree,
          please do not use the Service.
        </p>
      </LegalSection>

      <LegalSection title="Information we collect">
        <h3 className="text-sm font-semibold text-gray-900">Information you provide</h3>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Account information:</strong> your email address, display name, password (stored
            as a hash), workspace details, and account preferences.
          </li>
          <li>
            <strong>Content and workspace data:</strong> videos, images, audio, transcripts,
            generated clips and adaptations, captions, hashtags, drafts, approvals, schedules, posts,
            and related metadata you upload or create in the Service.
          </li>
          <li>
            <strong>Communications:</strong> messages you send us, support requests, and feedback.
          </li>
        </ul>

        <h3 className="text-sm font-semibold text-gray-900">Information from connected platforms</h3>
        <p>
          When you choose to connect a third-party account (such as TikTok, Instagram, Facebook,
          YouTube, or LinkedIn), we receive information you authorize us to access through that
          platform&apos;s OAuth permissions. Depending on the platform and permissions granted, this
          may include your platform account or Page ID, username or display name, profile details,
          OAuth access and refresh tokens, and content or performance data needed to publish posts
          and show analytics. We do not receive or store your passwords for third-party platforms.
        </p>

        <h3 className="text-sm font-semibold text-gray-900">Information collected automatically</h3>
        <p>
          When you use the Service, we may collect technical and usage information such as IP
          address, browser and device type, pages and features used, timestamps, error logs, and
          session identifiers. We use cookies and similar storage to keep you signed in, secure your
          session, and remember workspace preferences.
        </p>
      </LegalSection>

      <LegalSection title="How we use information">
        <p>We use information to:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Provide, operate, maintain, and secure the Service, including creating and authenticating accounts.</li>
          <li>
            Store and process your content, generate adaptations, captions, clips, and insights using
            automated and AI-assisted tools at your direction.
          </li>
          <li>
            Connect to third-party platforms, schedule and publish content you request, and retrieve
            performance data for your analytics dashboard.
          </li>
          <li>Send service-related notifications, such as verification and password-reset emails.</li>
          <li>Respond to support requests and communicate with you about the Service.</li>
          <li>Monitor, debug, prevent fraud or abuse, and improve the reliability and features of the Service.</li>
          <li>Comply with applicable law and enforce our Terms of Service.</li>
        </ul>
        <p>
          If you are located in the European Economic Area or the United Kingdom, we rely on the
          following legal bases: performance of a contract (providing the Service you request),
          legitimate interests (operating, securing, and improving the Service), consent (where you
          have given it, such as connecting a platform or receiving optional communications), and
          legal obligations.
        </p>
      </LegalSection>

      <LegalSection title="How we share information">
        <p>We do not sell your personal information. We share information only as described below:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Service providers:</strong> companies that help us host and operate the Service,
            including cloud hosting, storage, database, security, notification, and AI-processing
            providers. They process information on our behalf under appropriate confidentiality and
            data-protection obligations.
          </li>
          <li>
            <strong>Connected platforms:</strong> when you ask us to connect or publish to a platform,
            we share the content and information necessary to complete that action with the platform
            you selected.
          </li>
          <li>
            <strong>Legal and safety:</strong> we may disclose information if required by law or if we
            believe in good faith that disclosure is necessary to protect rights, safety, or security,
            or to investigate violations of our Terms.
          </li>
          <li>
            <strong>Business transfers:</strong> if we are involved in a merger, acquisition, financing,
            or sale of assets, information may be transferred as part of that transaction, subject to
            appropriate safeguards.
          </li>
        </ul>
        <p>
          We do not share personal information for cross-context behavioral advertising as that term
          is defined under applicable privacy laws.
        </p>
      </LegalSection>

      <LegalSection title="Cookies and local storage">
        <p>
          We use essential cookies and similar technologies for authentication, session management,
          security, and remembering basic preferences. Some features also use browser local storage
          (for example, to keep an unsent draft in the composer). We do not currently use advertising
          cookies or third-party tracking cookies. You can control cookies through your browser
          settings, but disabling essential cookies may prevent you from signing in or using parts of
          the Service.
        </p>
      </LegalSection>

      <LegalSection title="Data retention and deletion">
        <p>
          We retain information for as long as your account is active or as needed to provide the
          Service, resolve disputes, enforce agreements, and comply with legal obligations. When you
          disconnect a channel, we revoke or delete the stored credentials for that channel and stop
          publishing to it. You can delete uploaded assets and posts in the Service, and you can
          permanently delete your account from the Settings page. Account deletion removes your
          account, connected channels, assets, and posts from active systems, though limited copies
          may remain in backups and logs for a reasonable period or as required by law.
        </p>
      </LegalSection>

      <LegalSection title="Security">
        <p>
          We use reasonable administrative, technical, and organizational safeguards designed to
          protect information, including encrypted connections (HTTPS/TLS), access controls, and
          server-side storage of third-party access tokens. No method of transmission or storage is
          completely secure, and we cannot guarantee absolute security. Please keep your account
          credentials confidential and notify us promptly if you believe your account has been
          compromised.
        </p>
      </LegalSection>

      <LegalSection title="Your rights and choices">
        <p>
          Depending on where you live, you may have rights to access, correct, delete, or export your
          personal information; object to or restrict certain processing; withdraw consent; and
          receive equal service regardless of exercising your rights. California residents may also
          request to know, delete, or correct personal information and to opt out of sale or sharing;
          we do not sell personal information or share it for cross-context behavioral advertising.
        </p>
        <p>
          You can update account information in Settings, disconnect connected platforms from the
          Channels page, revoke app access from the third-party platform&apos;s settings, or delete
          your account in Settings. To make another privacy request, please contact us through{" "}
          <LegalContactLink />. We may need to verify your identity before completing a request and
          will respond within the timeframe required by applicable law. You may also have the right to
          lodge a complaint with your local data-protection authority.
        </p>
      </LegalSection>

      <LegalSection title="International data transfers">
        <p>
          The Service is hosted on cloud infrastructure and may process information in the United
          States and other countries where we or our service providers operate. Where required by
          law, we use appropriate safeguards for cross-border transfers, such as contractual
          protections.
        </p>
      </LegalSection>

      <LegalSection title="Children&apos;s privacy">
        <p>
          The Service is not directed to children under 13 years of age, or under the minimum age of
          digital consent in your jurisdiction. We do not knowingly collect personal information from
          children. If you believe a child has provided us with personal information, please contact
          us so we can take appropriate action.
        </p>
      </LegalSection>

      <LegalSection title="Third-party platforms and links">
        <p>
          Connecting to or publishing through third-party platforms is subject to those platforms&apos;
          own terms and privacy policies. We are not responsible for the privacy practices of
          third-party services. We encourage you to review their policies before connecting an
          account or publishing content.
        </p>
      </LegalSection>

      <LegalSection title="Changes to this policy">
        <p>
          We may update this Privacy Policy from time to time. When we do, we will revise the
          &ldquo;Last updated&rdquo; date above. If changes are material, we will provide reasonable
          notice, such as by email or a prominent notice in the Service. Continued use of the Service
          after the updated policy takes effect means you accept the updated policy.
        </p>
      </LegalSection>

      <LegalSection title="Contact us">
        <p>
          If you have questions or requests about this Privacy Policy or your personal information,
          please reach out through <LegalContactLink />. Please do not include sensitive personal
          information in a public support request; let us know if you need a private channel.
        </p>
      </LegalSection>
    </LegalPageShell>
  )
}
