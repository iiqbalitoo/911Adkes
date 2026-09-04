(function () {
	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
	if (typeof gsap === 'undefined' || typeof ScrollTrigger === 'undefined') return;
	gsap.registerPlugin(ScrollTrigger);

	var ease = 'power2.out';

	gsap.from('[data-hero]', { opacity: 0, y: 26, duration: 0.9, stagger: 0.12, ease: ease, delay: 0.2 });

	var reveal = document.querySelectorAll('[data-reveal]');
	if (reveal.length) {
		gsap.set(reveal, { opacity: 0, y: 20 });
		ScrollTrigger.batch(reveal, {
			start: 'top 85%',
			once: true,
			onEnter: function (els) {
				gsap.to(els, { opacity: 1, y: 0, duration: 0.8, stagger: 0.09, ease: ease, overwrite: true });
			}
		});
	}
})();
