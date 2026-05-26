import type { CSSProperties } from "react";

const particles = [
  ["9%", "18%", "16s", "0s", "2px", "0.36"],
  ["17%", "68%", "22s", "-8s", "1px", "0.28"],
  ["24%", "36%", "19s", "-3s", "2px", "0.34"],
  ["31%", "82%", "27s", "-11s", "3px", "0.22"],
  ["42%", "22%", "21s", "-5s", "1px", "0.30"],
  ["49%", "58%", "18s", "-9s", "2px", "0.38"],
  ["57%", "14%", "25s", "-2s", "2px", "0.24"],
  ["63%", "74%", "20s", "-13s", "1px", "0.32"],
  ["71%", "32%", "28s", "-6s", "3px", "0.20"],
  ["78%", "64%", "17s", "-10s", "2px", "0.34"],
  ["84%", "20%", "24s", "-4s", "1px", "0.30"],
  ["90%", "78%", "26s", "-15s", "2px", "0.26"],
  ["36%", "48%", "23s", "-7s", "1px", "0.28"],
  ["68%", "50%", "19s", "-12s", "2px", "0.33"]
];

function particleStyle([x, y, duration, delay, size, opacity]: string[]): CSSProperties {
  return {
    "--x": x,
    "--y": y,
    "--duration": duration,
    "--delay": delay,
    "--size": size,
    "--opacity": opacity
  } as CSSProperties;
}

export function HomeAtmosphere() {
  return (
    <div aria-hidden="true" className="home-atmosphere pointer-events-none fixed inset-0 z-[1] overflow-hidden">
      <div className="home-atmosphere-haze home-atmosphere-haze-left" />
      <div className="home-atmosphere-haze home-atmosphere-haze-right" />
      <div className="home-atmosphere-haze home-atmosphere-haze-center" />
      {particles.map((particle, index) => (
        <span key={index} className="home-atmosphere-particle" style={particleStyle(particle)} />
      ))}
    </div>
  );
}
