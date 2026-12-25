import Image from "next/image";
import { Clapperboard, ImageIcon, Music2, ScrollText } from "lucide-react";
import Link from "next/link";
import type { CategoryMeta } from "@/lib/types";

const formats = {
  image: [ImageIcon, "Узнай по кадру"],
  music: [Music2, "Узнай по звуку"],
  video: [Clapperboard, "Узнай по сцене"],
  description: [ScrollText, "Узнай по словам"],
} as const;

export function CategoryCard({ category }: { category: CategoryMeta }) {
  const [Icon, caption] = formats[category.icon];
  return (
    <Link href={`/category/${category.type}`} className="quiz-card">
      <Image
        src={`/format-cover/${category.type}`}
        alt=""
        width={1448}
        height={1086}
        unoptimized
        priority
      />
      <div>
        <Icon aria-hidden="true" />
        <h2>{category.displayName}</h2>
        <p>{caption}</p>
      </div>
    </Link>
  );
}
