import { noMotion } from "@/lib/gsap";

/** A small gold dot flies from the pressed button to the cart, so the change is noticed; the cart squashes when it lands. */
export function flyToCart(from: HTMLElement | null) {
  const cart = document.querySelector<HTMLElement>(".cart-link");
  if (!from || !cart || noMotion()) return;
  const a = from.getBoundingClientRect();
  const b = cart.getBoundingClientRect();
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const x = document.createElement("span");
  const dot = document.createElement("i");
  x.className = "fly";
  x.setAttribute("aria-hidden", "true");
  x.style.left = `${a.left + a.width / 2 - 9}px`;
  x.style.top = `${a.top + a.height / 2 - 9}px`;
  x.appendChild(dot);
  document.body.appendChild(x);
  // across and up with different easings: the path comes out as an arc
  x.animate([{ transform: "translateX(0)" }, { transform: `translateX(${dx}px)` }], { duration: 600, easing: "cubic-bezier(.3,.6,.4,1)", fill: "forwards" });
  const up = dot.animate(
    [{ transform: "translateY(0) scale(1)" }, { transform: "translateY(14px) scale(.7)", offset: 0.15 }, { transform: `translateY(${dy}px) scale(.8)` }],
    { duration: 600, easing: "cubic-bezier(.5,0,.7,.4)", fill: "forwards" },
  );
  up.onfinish = () => {
    x.remove();
    cart.animate([{ transform: "scale(1)" }, { transform: "scale(1.14,.86)" }, { transform: "scale(.95,1.06)" }, { transform: "scale(1)" }], { duration: 320, easing: "ease-out" });
  };
}
