// The top-left cat of the seasonal background shares fun facts in a speech bubble (CSS in fun-facts.css).
// A random fact for the current theme (theme.js) each time the page loads or the theme changes.
(function () {
  var SPOOKY = [
    'Black cats are good luck in Britain and Japan!',
    'A group of cats is called a clowder.',
    'Cats sleep 12 to 16 hours a day.',
    'Cats can\'t taste sweet things.',
    'Cats have whiskers on the backs of their front legs.',
    'A black cat\'s fur can turn rusty brown in the sun.',
    'Pumpkins are fruit, not vegetables.',
    'The first jack-o\'-lanterns were carved from turnips.',
    'The heaviest pumpkin ever weighed over 1,200 kg!',
    'Bats are the only mammals that can truly fly.',
    'Vampire bats can run along the ground.',
    'Some bats live for over 40 years.',
    'My name is Miso!',
    'A group of bats is called a colony.',
    'Your skull is made of 22 bones.',
    'Babies have around 300 bones. Adults have 206.',
    'Halloween grew out of Samhain, an old Gaelic festival.',
    'Fear of Halloween is called samhainophobia.',
    'Candy corn has been around since the 1880s.',
    'Owls can\'t move their eyes, so they turn their heads.'
  ];
  var CHRISTMAS = [
    'My name is Miso!',
    'A group of cats is called a clowder.',
    'Cats sleep 12 to 16 hours a day.',
    'Cats can\'t taste sweet things.',
    'Cats love to climb Christmas trees. Sorry!',
    'No two snowflakes are exactly alike.',
    'Most snowflakes have six sides.',
    'The world\'s biggest snowman was over 37 metres tall!',
    'Glass baubles were first made in Germany in the 1840s.',
    'Jingle Bells was first written for Thanksgiving.',
    'Jingle Bells was the first song played in space.',
    'Candy canes are said to be shaped like a shepherd\'s crook.',
    'Male reindeer drop their antlers in winter, so Santa\'s team are all girls!',
    'Reindeer eyes turn from gold to blue in winter.',
    'Christmas crackers were invented in London in 1847.',
    'Rudolph was made up for a 1939 colouring book.',
    'Mistletoe has no roots. It grows on trees.',
    'Christmas trees take about 10 years to grow.',
    'Wrapping paper became popular in 1917, when a shop ran out of tissue.',
    'Gingerbread houses come from Germany.'
  ];

  var bubble = document.createElement('p');
  bubble.className = 'fun-fact';

  function pick() {
    var facts = document.documentElement.classList.contains('theme-christmas') ? CHRISTMAS : SPOOKY;
    var fact = facts[Math.floor(Math.random() * facts.length)];
    bubble.textContent = fact;
    // Text area grows with length x size², so size ~ 1/sqrt(length), in background-tile units (see the CSS)
    bubble.style.setProperty('--fs', Math.min(10, 52 / Math.sqrt(fact.length)).toFixed(2));
  }

  document.addEventListener('themechange', pick);
  document.addEventListener('DOMContentLoaded', function () {
    pick();
    document.body.appendChild(bubble);
  });
})();
