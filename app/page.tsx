import { Deco } from "@/components/Deco";
import { CardGrid } from "@/components/CardGrid";
import { AuthRequiredCard } from "@/components/AuthRequiredCard";
import { CategoryCard } from "@/components/CategoryCard";
import { getCurrentAdminUser } from "@/lib/auth";
import { CATEGORY_META } from "@/lib/categories";

export default async function HomePage() {
  const adminUser = await getCurrentAdminUser();

  return (
    <main className="quiz-shell">
      {adminUser ? (
        <section className="quiz-menu home relative z-10">
          <header>
            <b>CinemaMusic Quiz</b>
            <Deco />
            <h1>Во что сыграем?</h1>
          </header>
          <CardGrid>
            {CATEGORY_META.map((category) => (
              <CategoryCard key={category.type} category={category} />
            ))}
          </CardGrid>
        </section>
      ) : (
        <AuthRequiredCard />
      )}
    </main>
  );
}
