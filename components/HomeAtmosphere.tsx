import type { CSSProperties } from "react";

const particles = [
  ["8%", "22%", "18s", "0s", "3px", "0.62"],
  ["14%", "70%", "24s", "-8s", "2px", "0.46"],
  ["21%", "38%", "19s", "-3s", "3px", "0.58"],
  ["29%", "82%", "28s", "-11s", "4px", "0.38"],
  ["37%", "18%", "23s", "-5s", "2px", "0.48"],
  ["45%", "56%", "18s", "-9s", "3px", "0.68"],
  ["52%", "28%", "26s", "-2s", "2px", "0.46"],
  ["58%", "76%", "21s", "-13s", "2px", "0.54"],
  ["64%", "18%", "30s", "-6s", "4px", "0.36"],
  ["70%", "42%", "20s", "-10s", "3px", "0.60"],
  ["76%", "68%", "17s", "-4s", "2px", "0.56"],
  ["82%", "26%", "25s", "-12s", "3px", "0.52"],
  ["88%", "78%", "29s", "-15s", "3px", "0.42"],
  ["93%", "46%", "22s", "-7s", "2px", "0.50"],
  ["34%", "50%", "24s", "-14s", "2px", "0.48"],
  ["48%", "34%", "27s", "-18s", "4px", "0.34"],
  ["56%", "62%", "16s", "-6s", "2px", "0.66"],
  ["67%", "56%", "23s", "-16s", "3px", "0.58"],
  ["73%", "12%", "31s", "-20s", "2px", "0.40"],
  ["86%", "58%", "19s", "-9s", "4px", "0.44"],
  ["18%", "48%", "32s", "-22s", "2px", "0.42"],
  ["39%", "74%", "21s", "-17s", "3px", "0.50"]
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
    <div aria-hidden="true" className="home-atmosphere pointer-events-none fixed inset-0 z-[2] overflow-hidden">
      <div className="home-atmosphere-haze home-atmosphere-haze-left" />
      <div className="home-atmosphere-haze home-atmosphere-haze-right" />
      <div className="home-atmosphere-haze home-atmosphere-haze-center" />
      {particles.map((particle, index) => (
        <span key={index} className="home-atmosphere-particle" style={particleStyle(particle)} />
      ))}
    </div>
  );
}
