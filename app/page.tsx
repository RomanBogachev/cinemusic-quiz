import { CardGrid } from "@/components/CardGrid";
import { AuthRequiredCard } from "@/components/AuthRequiredCard";
import { CategoryCard } from "@/components/CategoryCard";
import { CinemaBackground } from "@/components/CinemaBackground";
import { HomeAtmosphere } from "@/components/HomeAtmosphere";
import { getCurrentAdminUser } from "@/lib/auth";
import { CATEGORY_META } from "@/lib/categories";

export default async function HomePage() {
  const adminUser = await getCurrentAdminUser();

  return (
    <main className="relative min-h-screen overflow-hidden px-5 py-8 text-white md:px-10">
      <CinemaBackground variant="theater" />
      <HomeAtmosphere />
      {adminUser ? (
        <section className="quiz-menu home relative z-10">
          <header>
            <b>CinemaMusic Quiz</b>
            <h1>Выберите формат</h1>
          </header>
          <CardGrid>
            {CATEGORY_META.map((category, index) => (
              <CategoryCard key={category.type} category={category} index={index} />
            ))}
          </CardGrid>
        </section>
      ) : (
        <AuthRequiredCard />
      )}
    </main>
  );
}
