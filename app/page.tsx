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
        <section className="relative z-10 mx-auto flex min-h-[calc(100vh-4rem)] max-w-7xl flex-col justify-center py-8">
          <div className="mb-10">
            <div className="max-w-5xl">
              <div className="mb-5 inline-flex rounded-full border border-amber-100/18 bg-black/35 px-4 py-2 text-xs font-bold uppercase tracking-[0.22em] text-amber-200/85 shadow-[0_18px_60px_rgba(0,0,0,0.35)] backdrop-blur-md">
                Домашний квиз
              </div>
              <h1 className="text-5xl font-extrabold leading-[0.92] tracking-[-0.055em] text-white [text-shadow:0_12px_46px_rgba(0,0,0,0.75)] md:text-7xl lg:text-8xl">
                Квиз для вечера с друзьями
              </h1>
              <p className="mt-7 max-w-3xl text-lg leading-8 text-amber-50/74 md:text-xl">
                Выберите формат, откройте тематическую карточку и показывайте вопросы на ноутбуке или телевизоре. Ответ раскрывается только по команде ведущего.
              </p>
              <div className="mt-7 flex flex-wrap gap-2.5 text-xs font-bold uppercase tracking-[0.14em] text-amber-100/75">
                <span className="rounded-full border border-white/10 bg-white/8 px-3 py-2 backdrop-blur">Фото</span>
                <span className="rounded-full border border-white/10 bg-white/8 px-3 py-2 backdrop-blur">Музыка</span>
                <span className="rounded-full border border-white/10 bg-white/8 px-3 py-2 backdrop-blur">Видео</span>
              </div>
            </div>
          </div>
          <div className="grid gap-5 lg:grid-cols-3">
            {CATEGORY_META.map((category, index) => (
              <CategoryCard key={category.type} category={category} index={index} />
            ))}
          </div>
        </section>
      ) : (
        <AuthRequiredCard />
      )}
    </main>
  );
}
