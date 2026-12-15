import Image from "next/image";

/**
 * Right-hand banner panel of the SuperAdmin login screen, matching the Web portal.
 */
export function LoginHero() {
  return (
    <div className="hidden lg:block lg:w-1/2 relative bg-slate-100">
      <Image
        unoptimized
        src="/images/common/signup-right-image.png"
        alt="SuperAdmin Sign In banner"
        fill
        className="object-cover"
        priority
      />
    </div>
  );
}
